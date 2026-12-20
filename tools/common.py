"""Shared input checks and MaGMa output for both spreadsheet converters."""
import re
from string import ascii_uppercase

import pandas as pd
import yaml


EXCEL_ERRORS = {'#N/A', '#REF!', '#VALUE!', '#NAME?', '#DIV/0!', '#NUM!', '#NULL!'}


def read_excel_sheets(file_path, columns_by_sheet):
    """Report input errors before pandas turns them into indistinguishable blank cells."""
    if not str(file_path).lower().endswith('.xlsx'):
        raise ValueError('Please save the workbook as an XLSX file.')

    with pd.ExcelFile(file_path, engine='openpyxl') as workbook:
        for key, columns in columns_by_sheet.items():
            name = workbook.sheet_names[key] if isinstance(key, int) else key
            rows = workbook.book[name].iter_rows()
            # The L1 sheet has a title above its column headings.
            header = next((row for row in rows if any(cell.value in columns for cell in row)), None)
            if header is None:
                raise ValueError(f"No matching column headings found in sheet '{name}'.")
            inputs = {i for i, cell in enumerate(header) if ' '.join(str(cell.value).split()) in columns}
            problems = []
            for row in rows:
                # A sparse sheet can omit trailing blank cells.
                for i, cell in enumerate(row):
                    if i in inputs and (cell.data_type == 'e' or cell.value in EXCEL_ERRORS):
                        problems.append(f'{cell.coordinate} contains the Excel error {cell.value}')
            if problems:
                raise ValueError(f"Nothing was converted. Check sheet '{name}'.\n" + '\n'.join(problems))

        # Keep identifiers such as "007" and "NA" exactly as entered. Only blank cells are missing.
        return pd.read_excel(workbook, sheet_name=list(columns_by_sheet), dtype=object,
                             keep_default_na=False, na_values=[''])


def fraction_to_percentage(value):
    """Convert a spreadsheet fraction to a percentage, validating before rounding."""
    if pd.isnull(value):
        return None
    try:
        fraction = float(value)
    except (ValueError, TypeError):
        fraction = None
    if isinstance(value, bool) or fraction is None or not 0 <= fraction <= 1:
        raise ValueError(f'"{value}" is not a fraction from 0 to 1')
    return round(fraction * 100, 2)


def split_rule(identifier, name, techniques):
    """Give each technique a rule. Append the same letter to its ID and name when splitting."""
    if len(techniques) > len(ascii_uppercase):
        raise ValueError(f'Rule "{identifier}" has more than 26 techniques.')
    for i, technique in enumerate(techniques):
        letter = ascii_uppercase[i] if len(techniques) > 1 else ''
        yield identifier + letter, f'{name} - {letter}' if letter else name, technique


class MagmaDumper(yaml.SafeDumper):
    """Also quote numeric strings that a YAML 1.2 reader would resolve differently from PyYAML."""


MagmaDumper.add_implicit_resolver(
    'tag:yaml.org,2002:float',
    re.compile(r'^[-+]?(?:0o[0-7]+|(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?)$'),
    list('0123456789+-.'),
)


def save_to_yaml(yaml_entries, output_file):
    """Check final IDs after splitting by technique, before touching any existing output."""
    if not yaml_entries:
        raise ValueError('Nothing was converted: no use cases to save.')
    seen = set()
    for entry in yaml_entries:
        domain, identifier = entry['domain'], entry['id']
        if identifier in ('IN', 'THR', 'none') or re.search(r'[\s,]', identifier):
            raise ValueError(f'Invalid or reserved use case ID "{identifier}" in {domain}.')
        if (domain, identifier) in seen:
            raise ValueError(f'Duplicate use case ID "{identifier}" in {domain} after splitting rules by technique.')
        seen.add((domain, identifier))

    text = yaml.dump(yaml_entries, Dumper=MagmaDumper, default_flow_style=False)
    with open(output_file, 'w', encoding='utf-8') as yaml_file:
        yaml_file.write(text)
