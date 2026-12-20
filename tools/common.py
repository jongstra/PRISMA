"""Shared input checks and MaGMa output for both spreadsheet converters."""
import json
import re
from decimal import Decimal, InvalidOperation
from functools import cache
from graphlib import CycleError, TopologicalSorter
from pathlib import Path
from string import ascii_uppercase

import pandas as pd
import yaml


EXCEL_ERRORS = {'#N/A', '#REF!', '#VALUE!', '#NAME?', '#DIV/0!', '#NUM!', '#NULL!'}


def input_columns(headers, expected, source):
    """Check before pandas silently renames duplicate headings such as 'techniques' to 'techniques.1'."""
    found = {}
    for index, header in enumerate(headers):
        name = ' '.join(str(header).split())
        if name in expected:
            if name in found:
                raise ValueError(f'Duplicate column "{name}" in {source}.')
            found[name] = index
    return set(found.values())


def read_excel_sheets(file_path, columns_by_sheet):
    """Report input errors before pandas turns them into indistinguishable blank cells."""
    if not str(file_path).lower().endswith('.xlsx'):
        raise ValueError('Please save the workbook as an XLSX file.')

    with pd.ExcelFile(file_path, engine='openpyxl') as workbook:
        for key, columns in columns_by_sheet.items():
            name = workbook.sheet_names[key] if isinstance(key, int) else key
            sheet = workbook.book[name]
            # Some producers understate the used range. Scan all cells, just as pandas does.
            sheet.reset_dimensions()
            rows = sheet.iter_rows()
            # The L1 sheet has a title above its column headings.
            header = next((row for row in rows if any(cell.value in columns for cell in row)), None)
            if header is None:
                raise ValueError(f"No matching column headings found in sheet '{name}'.")
            inputs = input_columns((cell.value for cell in header), columns, f"sheet '{name}'")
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
    """Keep the entered precision. A tiny manual visibility must not become an automatic zero."""
    if pd.isnull(value):
        return None
    try:
        # Decimal silently removes underscores anywhere, even in malformed fractions such as 0._75.
        text = str(value)
        fraction = None if '_' in text else Decimal(text)
    except InvalidOperation:
        fraction = None
    if fraction is None or not fraction.is_finite() or not 0 <= fraction <= 1:
        raise ValueError(f'"{value}" is not a fraction from 0 to 1')
    return float(fraction * 100)


def unique_techniques(techniques):
    """Normalize before assigning letters so repeated techniques cannot change the averages."""
    return list(dict.fromkeys(t.strip().upper() for t in techniques))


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


@cache
def technique_ids(domain):
    """Use the same domain and sub-techniques as the browser's import check."""
    path = Path(__file__).resolve().parents[1] / 'frontend' / 'public' / 'tactics_and_techniques_by_domain.json'
    catalog = json.loads(path.read_text(encoding='utf-8'))
    ids = set()
    for tactic in catalog[domain.removesuffix('-attack')]['tactics']:
        for technique in tactic['techniques']:
            ids.add(technique['external_id'])
            ids.update(sub['external_id'] for sub in technique.get('sub_techniques', []))
    return ids


def save_to_yaml(yaml_entries, output_file, *, input_file):
    """Check final IDs after splitting by technique, before touching any existing output."""
    if Path(output_file).exists() and Path(input_file).samefile(output_file):
        raise ValueError('Choose a different output file to keep the original spreadsheet intact.')
    if not yaml_entries:
        raise ValueError('Nothing was converted: no use cases to save.')
    parents = {}
    for entry in yaml_entries:
        domain, identifier = entry['domain'], entry['id']
        if identifier in ('IN', 'THR', 'none') or re.search(r'[\s,\ufeff]', identifier):
            raise ValueError(f'Invalid or reserved use case ID "{identifier}" in {domain}.')
        if (domain, identifier) in parents:
            raise ValueError(f'Duplicate use case ID "{identifier}" in {domain} after splitting rules by technique.')
        parents[domain, identifier] = [(domain, parent) for parent in entry.get('parentIds', [])]
        technique = entry.get('attackTechniqueId')
        if technique and technique != 'none' and technique not in technique_ids(domain):
            raise ValueError(f'Unknown technique "{technique}" for rule "{identifier}" in {domain}.')

    try:
        TopologicalSorter(parents).prepare()
    except CycleError as error:
        cycle = ' → '.join(identifier for _, identifier in error.args[1])
        raise ValueError(f'Parent cycle: {cycle}.') from None

    text = yaml.dump(yaml_entries, Dumper=MagmaDumper, default_flow_style=False)
    with open(output_file, 'w', encoding='utf-8') as yaml_file:
        yaml_file.write(text)
