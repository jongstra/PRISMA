"""Tests for the MaGMa Excel converter (convert_magma_excel.py), with the MaGMa template from templates/."""
from pathlib import Path

from openpyxl import load_workbook
import pandas as pd
import pytest
import yaml

import convert_magma_excel as magma_excel

ROOT = Path(__file__).resolve().parents[2]

TEMPLATE = ROOT / 'templates' / 'magma_template.xlsx'
DOMAIN = 'enterprise-attack'


@pytest.fixture(scope='module')
def sheets():
    return magma_excel.load_data(TEMPLATE)


def test_the_template_gives_the_example_file(tmp_path):
    output = tmp_path / 'template.yaml'
    magma_excel.convert(TEMPLATE, output, DOMAIN)
    assert output.read_text() == (ROOT / 'examples' / 'magma' / 'template.yaml').read_text()


@pytest.mark.parametrize("gap", [8, 12])
def test_blank_rows_do_not_end_the_business_risk_list(tmp_path, gap):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L1 UC']
    expected = [sheet[f'C{i}'].value for i in range(7, 15) if i != gap]
    for cell in sheet[gap]:
        if cell.value is not None:
            cell.value = None
    source, output = tmp_path / 'gap.xlsx', tmp_path / 'risks.yaml'
    book.save(source)
    magma_excel.convert(source, output, DOMAIN)
    rows = yaml.safe_load(output.read_text())
    assert [row['id'] for row in rows if row['level'] == 1] == expected
    template = yaml.safe_load((ROOT / 'examples' / 'magma' / 'template.yaml').read_text())
    assert [row for row in rows if row['level'] == 2] == [row for row in template if row['level'] == 2]


def test_missing_formula_results_warn_about_unlinked_cases(tmp_path, capsys):
    source, output = tmp_path / 'uncalculated.xlsx', tmp_path / 'risks.yaml'
    load_workbook(TEMPLATE).save(source)  # openpyxl writes the formulas without cached results.
    magma_excel.convert(source, output, DOMAIN)
    warning = capsys.readouterr().err
    assert '38 L2 use cases without an L1 parent' in warning
    assert 'recalculate' in warning


def test_a_populated_risk_without_an_id_reports_the_row_and_preserves_output(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L1 UC']
    sheet['C8'].value = None
    sheet['N15'] = 0  # Zero is a supplied impact, even without a name.
    source, output = tmp_path / 'missing-id.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match='L1 UC') as error:
        magma_excel.convert(source, output, DOMAIN)
    for row in (8, 15):
        assert f'row {row}: it has no identifier' in str(error.value)
    assert output.read_text() == 'existing data'


@pytest.mark.parametrize('level, cells', [
    (2, {'B42': 'FIN', 'E43': 'A description'}),
    (3, {'E3': 'IN-REC', 'H4': 'A description', 'N5': 0, 'O6': 0.75, 'P7': 0, 'S8': 'Firewall',
         'O2': 0.75}),  # Real data on the template prompt row must not be discarded.
])
def test_any_populated_input_requires_an_id(tmp_path, level, cells):
    book = load_workbook(TEMPLATE, data_only=True)
    name = f'L{level} UC'
    for address, value in cells.items():
        book[name][address] = value
    source, output = tmp_path / 'incomplete.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match=name) as error:
        magma_excel.convert(source, output)
    for address in cells:
        assert f'row {address[1:]}: it has no identifier' in str(error.value)
    assert output.read_text() == 'existing data'


@pytest.mark.parametrize('level, cells', [
    (1, {'N7': 75, 'O8': -0.01, 'P9': 'NaN'}),
    (3, {'N3': 'bad', 'O3': 1.00001, 'P3': -1}),
])
def test_invalid_fractions_report_each_cell_and_preserve_output(tmp_path, level, cells):
    book = load_workbook(TEMPLATE, data_only=True)
    name = f'L{level} UC'
    book['L3 UC']['F3'] = 'CHECK'
    for address, value in cells.items():
        book[name][address] = value
    source, output = tmp_path / 'invalid.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match=name) as error:
        magma_excel.convert(source, output)
    for address in cells:
        assert address in str(error.value)
    assert output.read_text() == 'existing data'


def test_native_excel_errors_stop_conversion_before_values_are_lost(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L3 UC']
    sheet['E3'], sheet['I3'], sheet['P3'] = '#N/A', '#REF!', '#DIV/0!'
    source = tmp_path / 'errors.xlsx'
    book.save(source)
    output = tmp_path / 'previous.yaml'
    output.write_text('existing data')

    with pytest.raises(ValueError, match='L3 UC') as error:
        magma_excel.convert(source, output, DOMAIN)
    for address in ('E3', 'I3', 'P3'):
        assert f'{address} contains the Excel error {sheet[address].value}' in str(error.value)
    assert output.read_text() == 'existing data'


@pytest.mark.parametrize('cells, message', [
    ({'T1': 'Implementation %'}, 'Duplicate.*Implementation %'),
    ({'F3': 'A', 'F4': '\ufeffA'}, 'use case ID'),
])
def test_ambiguous_sheet_inputs_preserve_output(tmp_path, cells, message):
    book = load_workbook(TEMPLATE, data_only=True)
    for address, value in cells.items():
        book['L3 UC'][address] = value
    source, output = tmp_path / 'ambiguous.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match=message):
        magma_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_text_ids_and_parent_references_survive_excel_and_yaml(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L3 UC']
    book['L2 UC']['C42'], book['L2 UC']['B42'] = '009', 'FIN'
    identifiers = ['007', '7', '008', '1e10', '1.e3', '-.5', '+.5', '0o777']
    for i, identifier in enumerate(identifiers, 3):
        sheet[f'F{i}'] = identifier
        sheet[f'G{i}'] = 'NA'
        sheet[f'E{i}'] = '009'
    source, output = tmp_path / 'ids.xlsx', tmp_path / 'ids.yaml'
    book.save(source)
    magma_excel.convert(source, output, DOMAIN)
    text = output.read_text()
    rules = [row for row in yaml.safe_load(text) if row['level'] == 3]
    assert [row['id'] for row in rules] == identifiers
    assert all(row['parentIds'] == ['009'] and row['name'] == 'NA' for row in rules)
    # The browser's YAML 1.2 parser recognizes more numeric forms than PyYAML.
    for identifier in identifiers:
        assert f"id: '{identifier}'" in text
    assert "- '009'" in text


def test_a_small_manual_visibility_stays_manual_and_repeated_techniques_count_once(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L3 UC']
    sheet['F3'], sheet['I3'], sheet['P3'] = 'R', 'T1030, t1030', 0.00001
    source, output = tmp_path / 'small.xlsx', tmp_path / 'small.yaml'
    book.save(source)
    magma_excel.convert(source, output)
    rule, = [r for r in yaml.safe_load(output.read_text()) if r['level'] == 3]
    assert rule['id'] == 'R' and rule['attackTechniqueId'] == 'T1030'
    assert rule['visibility'] == 0.001 and rule['visibilityFromAttackTechniqueOverride'] is True


def test_cyclic_parent_links_preserve_output(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L2 UC']
    sheet['B2'], sheet['B3'] = sheet['C3'].value, sheet['C2'].value
    source, output = tmp_path / 'cycle.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match='Parent cycle'):
        magma_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_unknown_technique_in_a_split_rule_preserves_output(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L3 UC']
    sheet['F3'], sheet['I3'] = 'R', 'T1059, T9999'
    source, output = tmp_path / 'unknown.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match='T9999'):
        magma_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_a_split_rule_cannot_take_another_rules_id(tmp_path):
    book = load_workbook(TEMPLATE, data_only=True)
    sheet = book['L3 UC']
    sheet['F3'], sheet['G3'], sheet['I3'] = 'R', 'Two techniques', 'T1059, T1105'
    sheet['F4'], sheet['G4'], sheet['I4'] = 'RA', 'Another rule', 'T1498'
    source, output = tmp_path / 'collision.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError, match='Duplicate use case ID "RA"'):
        magma_excel.convert(source, output, DOMAIN)
    assert output.read_text() == 'existing data'


def test_all_business_risks_are_converted_with_their_weights(sheets):
    # The template is empty apart from the MaGMa framework, so add weights for DOS to a copy of the L1 sheet.
    L1_sheet = sheets['L1 UC'].copy()
    header = L1_sheet.loc[L1_sheet.eq('L1 Use Case Identifier').any(axis=1)].iloc[0]
    column = {' '.join(str(value).split()): name for name, value in header.items()}
    weights = [column['Cumulative IN weight'], column['Cumulative THROUGH weight'], column['OUT weight']]
    L1_sheet[weights] = L1_sheet[weights].astype(object)
    L1_sheet.loc[L1_sheet[column['L1 Use Case Identifier']] == 'DOS', weights] = [0.05, 0, 0.95]

    # Not the fixed IN and THR use cases, which PRISMA already has.
    L1_usecases = {usecase['id']: usecase for usecase in magma_excel.process_data_L1(L1_sheet, DOMAIN)}
    assert list(L1_usecases) == ['FIN', 'DOS', 'ESP', 'CEO', 'EXT', 'SAB', 'INS', 'POL']
    assert [L1_usecases['DOS'].get(key) for key in ('inImpact', 'thrImpact', 'outImpact')] == [5, 0, 95]
    assert 'inImpact' not in L1_usecases['FIN']  # FIN has no weights, so its impacts stay empty.


def test_L2_use_cases_with_spaces_around_the_parent_id(sheets):
    extra_row = pd.DataFrame([{'L2 Use Case Identifier': 'CHECK-L2', 'Use Case Name': 'Spaces', 'L1 Use Case Identifier': ' ESP '}])
    L2_usecases = {usecase['id']: usecase for usecase in magma_excel.process_data_L2(pd.concat([sheets['L2 UC'], extra_row], ignore_index=True), DOMAIN)}
    assert len(L2_usecases) == 38 + 1
    assert L2_usecases['CHECK-L2']['parentIds'] == ['ESP']


def test_L3_rows_that_are_easy_to_get_wrong(sheets):
    # No technique, two techniques with spaces after the comma, the template's placeholder row, and an empty row.
    extra_rows = pd.DataFrame([
        {'Rule Identifier': ' CHECK-1 ', 'Technical Use Case Name': 'No technique', 'L2 Use Case Identifier': 'THR-DIS', 'Log source type': ' Firewall '},
        {'Rule Identifier': 'CHECK-2', 'Technical Use Case Name': 'Two techniques', 'L2 Use Case Identifier': ' THR-EXE ', 'ATT&CK techniques': 'T1059, T1105'},
        {'Rule Identifier': 'CHECK-3', 'Technical Use Case Name': '[Cloud audit]'},
        {'Technical Use Case Name': '[ADD NAME HERE]', 'Use Case Description': '[ADD DESCRIPTION HERE]', 'ATT&CK techniques': '[ADD TECHNIQUE HERE]'},
        {},
    ])
    L3_usecases = {usecase['id']: usecase for usecase in magma_excel.process_data_L3(pd.concat([sheets['L3 UC'], extra_rows], ignore_index=True), DOMAIN)}
    assert len(L3_usecases) == 4  # the template has no L3 use cases
    assert L3_usecases['CHECK-3']['name'] == '[Cloud audit]'
    assert (L3_usecases['CHECK-1']['attackTechniqueId'], L3_usecases['CHECK-1']['dataSource']) == ('none', 'Firewall')
    split = [(L3_usecases[id]['attackTechniqueId'], L3_usecases[id]['parentIds']) for id in ('CHECK-2A', 'CHECK-2B')]
    assert split == [('T1059', ['THR-EXE']), ('T1105', ['THR-EXE'])]


def test_an_L3_row_without_an_identifier_stops_the_conversion(sheets):
    # For example because the formula for the identifier gives an error.
    row = pd.DataFrame([{'Technical Use Case Name': 'Without ID', 'ATT&CK techniques': 'T1059'}], columns=sheets['L3 UC'].columns)
    with pytest.raises(ValueError, match='row 2: it has no identifier'):
        magma_excel.process_data_L3(row, DOMAIN)
