"""
Convert a filled-in MaGMa template (see templates/) to a MaGMa YAML file, which you load on PRISMA's MaGMa page:

    tools/.venv/bin/python tools/convert_magma_excel.py my_magma.xlsx my_magma.yaml

Add --domain mobile-attack or --domain ics-attack for another ATT&CK domain (the default is enterprise-attack).
"""
import argparse
import sys

import pandas as pd
from openpyxl.utils import get_column_letter

from common import EXCEL_ERRORS, fraction_to_percentage, read_excel_sheets, save_to_yaml, split_rule, unique_techniques


# Ignore calculated columns that PRISMA does not import, such as the Excel risk score.
INPUT_COLUMNS = {
    'L1 UC': {'L1 Use Case Identifier', 'Use Case Name', 'Description',
              'Cumulative IN weight', 'Cumulative THROUGH weight', 'OUT weight'},
    'L2 UC': {'L1 Use Case Identifier', 'L2 Use Case Identifier', 'Use Case Name', 'Use Case Description'},
    'L3 UC': {'Rule Identifier', 'Technical Use Case Name', 'Use Case Description', 'L2 Use Case Identifier',
              'ATT&CK techniques', 'Visibility %', 'Implementation %', 'Effectiveness %', 'Log source type'},
}


def load_data(file_path):
    return read_excel_sheets(file_path, INPUT_COLUMNS)


def text_cell(value):
    return '' if pd.isnull(value) else str(value)


def clean_text(value):
    return text_cell(value).strip()

# Helper function to read a comma-separated list of identifiers, such as "T1059, T1105".
def split_ids(value):
    return [id.strip() for id in clean_text(value).split(',') if id.strip()]


def percentage(row, column, problems):
    """Collect all bad fractions on this sheet, even when columns have been reordered."""
    try:
        return fraction_to_percentage(row[column])
    except ValueError as error:
        address = f'{get_column_letter(row.index.get_loc(column) + 1)}{row.name + 2}'
        problems.append(f'{address} ({column}): {error}')
        return None


def empty_row(row, sheet):
    """A zero, a parent or a note alone still makes a row nonempty."""
    return not any(clean_text(row.get(column)) for column in INPUT_COLUMNS[sheet])


def unused_prompt(row):
    """Skip the template instructions only when nobody has entered any data alongside them."""
    prompts = {
        'Technical Use Case Name': {'[ADD NAME HERE]'},
        'Use Case Description': {'[ADD DESCRIPTION HERE]'},
        'ATT&CK techniques': {'[ADD TECHNIQUE HERE]',
                              '[ADD TECHNIQUE HERE (e.g. T1059) TO AUTO-FILL L2 AND L1 SUGGESTIONS]'},
    }
    return clean_text(row['Technical Use Case Name']) == '[ADD NAME HERE]' and all(
        not (text := clean_text(row.get(column))) or text in prompts.get(column, ())
        for column in INPUT_COLUMNS['L3 UC']
    )


# Helper function that describes why a row cannot be converted, or returns None when it can.
def row_problem(id, other_ids):
    if id == '':
        return 'it has no identifier'
    errors = [value for value in [id] + other_ids if value in EXCEL_ERRORS]
    if errors:
        return f'it contains the Excel error {errors[0]}'
    return None

# Helper function to stop the conversion when rows cannot be converted.
def raise_for_problems(sheet_name, problems):
    if problems:
        raise ValueError(f"Nothing was converted, because of these rows in sheet '{sheet_name}':\n" + '\n'.join(problems))


def process_data_L1(df, domain):
    # The column headers are in the second row of the sheet. Use them as column names, without line breaks and double spaces.
    header_index = df.index[(df == 'L1 Use Case Identifier').any(axis=1)][0]
    df = df.loc[header_index + 1:].set_axis([' '.join(str(header).split()) for header in df.loc[header_index]], axis=1)

    usecases = []
    problems = []
    for index, row in df.iterrows():
        id = clean_text(row['L1 Use Case Identifier'])
        if id == 'Overall Performance':  # The template's next section starts here.
            break
        if id in ('IN', 'THR'):
            continue
        if not id:
            # Empty rows and section headings have no values in the imported columns.
            if not empty_row(row, 'L1 UC'):
                problems.append(f'row {index + 2}: it has no identifier')
            continue

        usecase = {
            'domain': domain,
            'level': 1,
            'name': clean_text(row['Use Case Name']),
            'id': id,
            'description': text_cell(row['Description']),
        }

        # Add the IN/THROUGH/OUT weights as impacts (in %). Empty weights stay empty: not every organisation uses every business risk.
        for key, column in [('inImpact', 'Cumulative IN weight'), ('thrImpact', 'Cumulative THROUGH weight'), ('outImpact', 'OUT weight')]:
            impact = percentage(row, column, problems)
            if impact is not None:
                usecase[key] = impact

        usecases.append(usecase)

    raise_for_problems('L1 UC', problems)
    return usecases


def process_data_L2(df, domain):
    usecases = []
    problems = []

    for index, row in df.iterrows():
        name = clean_text(row['Use Case Name'])
        id = clean_text(row['L2 Use Case Identifier'])
        description = text_cell(row['Use Case Description'])
        parents = split_ids(row['L1 Use Case Identifier'])

        # Skip empty rows, and collect the rows that cannot be converted (index + 2 is the row number in Excel).
        if not id and empty_row(row, 'L2 UC'):
            continue
        problem = row_problem(id, parents)
        if problem:
            problems.append(f'row {index + 2}: {problem}')
            continue

        usecase = {
            'domain': domain,
            'level': 2,
            'name': name,
            'id': id,
            'description': description,
            'parentIds': parents,
        }

        usecases.append(usecase)

    raise_for_problems('L2 UC', problems)
    return usecases


def process_data_L3(df, domain):
    usecases = []
    problems = []

    for index, row in df.iterrows():
        name_base = clean_text(row['Technical Use Case Name'])
        id_base = clean_text(row['Rule Identifier'])
        description = text_cell(row['Use Case Description'])
        parents = split_ids(row['L2 Use Case Identifier'])
        techniques = unique_techniques(split_ids(row['ATT&CK techniques']))
        data_source = clean_text(row.get('Log source type'))

        if not id_base and (empty_row(row, 'L3 UC') or unused_prompt(row)):
            continue
        problem = row_problem(id_base, parents + techniques)
        if problem:
            problems.append(f'row {index + 2}: {problem}')
            continue

        implementation = percentage(row, 'Implementation %', problems) or 0
        effectiveness = percentage(row, 'Effectiveness %', problems) or 0
        visibility = percentage(row, 'Visibility %', problems) or 0
        for id, name, technique in split_rule(id_base, name_base, techniques or ['none']):
            usecase = {
                'domain': domain,
                'level': 3,
                'name': name,
                'id': id,
                'description': description,
                'parentIds': parents,
                'visibility': visibility,
                'implementation': implementation,
                'effectiveness': effectiveness,
                'weight': 0,
                'impact': 0,
                'attackTechniqueId': technique,
                'visibilityFromAttackTechniqueOverride': visibility != 0
            }

            # Add the log source type as the data source of the use case.
            if data_source:
                usecase['dataSource'] = data_source

            usecases.append(usecase)

    raise_for_problems('L3 UC', problems)
    return usecases


def convert(input_file, output_file, domain='enterprise-attack'):
    """
    Convert a filled-in MaGMa template to a MaGMa YAML file that PRISMA can load.
    
    Args:
        input_file (str): The path to the input XLSX file.
        output_file (str): The path to the output YAML file.
        domain (str): The ATT&CK domain that all use cases are assigned to.
    """
    # Load data from the input file.
    df = load_data(input_file)
    
    # Process the DataFrame to create a list of dictionaries, representing the usecases.
    L1_usecases = process_data_L1(df['L1 UC'], domain)
    L2_usecases = process_data_L2(df['L2 UC'], domain)
    L3_usecases = process_data_L3(df['L3 UC'], domain)
    
    unlinked = sum(not row['parentIds'] for row in L2_usecases)
    if unlinked:
        print(f"Warning: {unlinked} L2 use case{'s' if unlinked != 1 else ''} without an L1 parent. "
              "If the parent IDs come from formulas, recalculate and save the workbook before converting it.",
              file=sys.stderr)

    save_to_yaml(L1_usecases + L2_usecases + L3_usecases, output_file, input_file=input_file)
    
    print(f"Data successfully converted and saved to {output_file}: {len(L1_usecases)} L1, {len(L2_usecases)} L2 and {len(L3_usecases)} L3 use cases.")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Convert a filled-in MaGMa template to MaGMa YAML.')
    parser.add_argument('input_file', help='the filled-in MaGMa template (.xlsx)')
    parser.add_argument('output_file', help='the MaGMa YAML file to write')
    parser.add_argument('--domain', default='enterprise-attack', choices=['enterprise-attack', 'mobile-attack', 'ics-attack'],
                        help='the ATT&CK domain of the use cases (default: enterprise-attack)')
    arguments = parser.parse_args()
    try:
        convert(arguments.input_file, arguments.output_file, arguments.domain)
    except ValueError as error:
        sys.exit(str(error))  # the rows that cannot be converted, without a Python traceback
    except KeyError as error:
        sys.exit(f'Nothing was converted: the template has no sheet or column {error}.')
