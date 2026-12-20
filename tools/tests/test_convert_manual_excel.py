"""Tests for the converter of a simple list of detection rules (convert_manual_excel.py)."""
from zipfile import ZipFile
from pathlib import Path

from openpyxl import Workbook
import pandas as pd
import pytest
import yaml

import convert_manual_excel as manual_excel

ROOT = Path(__file__).resolve().parents[2]


def test_one_L3_use_case_per_rule_and_technique():
    rules = pd.DataFrame([
        {'displayName': 'Rule A', 'Implementation': 0.5, 'techniques': "['T1059', 'T1105', ' t1059 ']"},
        {'displayName': 'Rule B', 'Implementation': 1, 'techniques': None},
    ])
    usecases = manual_excel.process_data(rules, 'enterprise-attack')
    assert [(u['id'], u['name'], u['attackTechniqueId'], u['implementation'], u['level']) for u in usecases] == [
        ('UC1A', 'Rule A - A', 'T1059', 50, 3),
        ('UC1B', 'Rule A - B', 'T1105', 50, 3),
        ('UC2', 'Rule B', '', 100, 3),
    ]
    # Without a parent: PRISMA shows the parent cell red, so one can be chosen.
    assert not any('parentIds' in usecase for usecase in usecases)


def test_rows_that_cannot_be_converted_are_listed_and_nothing_is_converted():
    rules = pd.DataFrame([
        {'displayName': 'Fine', 'Implementation': 0.5, 'techniques': "['T1059']"},
        {'displayName': None, 'Implementation': 0.5, 'techniques': "['T1059', 'T1105', ' t1059 ']"},
        {'displayName': 'Text', 'Implementation': 'abc', 'techniques': None},
        {'displayName': 'Too much', 'Implementation': 1.5, 'techniques': None},
        {'displayName': 'Typo', 'Implementation': 0.5, 'techniques': "['T1059'"},
    ])
    with pytest.raises(ValueError) as error:
        manual_excel.process_data(rules, 'enterprise-attack')
    assert str(error.value) == '\n'.join([
        'Nothing was converted, because of these rows:',
        'row 3: it has no name',
        'row 4: its Implementation "abc" is not a fraction from 0 to 1',
        'row 5: its Implementation "1.5" is not a fraction from 0 to 1',
        """row 6: its techniques "['T1059'" are not a list such as ['T1059', 'T1105']""",
    ])


def test_header_only_list_preserves_the_previous_output(tmp_path):
    source, output = tmp_path / 'rules.csv', tmp_path / 'previous.yaml'
    source.write_text('displayName;Implementation;techniques\n')
    output.write_text('existing data')
    with pytest.raises(ValueError, match='no use cases'):
        manual_excel.convert(source, output)
    assert output.read_text() == 'existing data'


@pytest.mark.parametrize('row, message', [
    ('Rule;0._75;[]', 'not a fraction'),
    ('Rule;0.75;[];', 'row 2'),
    ('Rule;0.75;"[]', 'row 2'),
])
def test_bad_csv_cells_do_not_shift_columns_or_overwrite_output(tmp_path, row, message):
    source, output = tmp_path / 'rules.csv', tmp_path / 'previous.yaml'
    source.write_text(f'displayName;Implementation;techniques\n{row}\n')
    output.write_text('existing data')
    with pytest.raises(ValueError, match=message):
        manual_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_quoted_csv_fields_blanks_and_bom_survive(tmp_path):
    source, output = tmp_path / 'rules.csv', tmp_path / 'rules.yaml'
    source.write_text('\ufeffdisplayName;Implementation;techniques\n"Rule; ""A""";;[]\n\nNA;7.5e-1\n')
    manual_excel.convert(source, output)
    a, b = yaml.safe_load(output.read_text())
    assert a['name'] == 'Rule; "A"' and 'implementation' not in a
    assert b['name'] == 'NA' and b['implementation'] == 75


@pytest.mark.parametrize('extension', ['csv', 'xlsx'])
def test_duplicate_input_columns_are_rejected_before_pandas_renames_them(tmp_path, extension):
    source, output = tmp_path / f'rules.{extension}', tmp_path / 'previous.yaml'
    rows = [['displayName', 'Implementation', 'techniques', 'techniques'], ['Rule', '0.5', '[]', "['T1059']"]]
    if extension == 'xlsx':
        book = Workbook()
        for row in rows:
            book.active.append(row)
        book.save(source)
    else:
        source.write_text('\n'.join(';'.join(row) for row in rows))
    output.write_text('existing data')
    with pytest.raises(ValueError, match='Duplicate.*techniques'):
        manual_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_output_cannot_be_an_alias_of_the_input(tmp_path):
    source, output = tmp_path / 'rules.csv', tmp_path / 'alias.yaml'
    original = 'displayName;Implementation;techniques\nRule;0.75;[]\n'
    source.write_text(original)
    output.hardlink_to(source)
    with pytest.raises(ValueError, match='different'):
        manual_excel.convert(source, output)
    assert source.read_text() == original


def test_native_excel_errors_in_a_rule_list_preserve_the_previous_output(tmp_path):
    book = Workbook()
    sheet = book.active
    sheet.append(['displayName', 'Implementation', 'techniques', 'Unused'])
    sheet.append(['A', '#DIV/0!', '#N/A', '#REF!'])
    source, output = tmp_path / 'rules.xlsx', tmp_path / 'previous.yaml'
    book.save(source)
    output.write_text('existing data')
    with pytest.raises(ValueError) as error:
        manual_excel.convert(source, output)
    assert 'B2 contains the Excel error #DIV/0!' in str(error.value)
    assert 'C2 contains the Excel error #N/A' in str(error.value)
    assert 'D2' not in str(error.value)
    assert output.read_text() == 'existing data'


def test_incorrect_sheet_dimensions_cannot_hide_workbook_errors(tmp_path):
    book = Workbook()
    book.active.append(manual_excel.COLUMNS)
    book.active.append(['Rule', '#DIV/0!', None])
    original, source = tmp_path / 'original.xlsx', tmp_path / 'incorrect.xlsx'
    book.save(original)
    with ZipFile(original) as before, ZipFile(source, 'w') as after:
        for path in before.namelist():
            data = before.read(path)
            if path.endswith('/sheet1.xml'):
                data = data.replace(b'<dimension ref="A1:C2"', b'<dimension ref="A1:A1"')
            after.writestr(path, data)
    with pytest.raises(ValueError, match='B2 contains the Excel error'):
        manual_excel.convert(source, tmp_path / 'rules.yaml')


@pytest.mark.parametrize('techniques', ["['T1059' 'T1105']", "['T1059', 'T9999']", "['T1059', '']"])
def test_invalid_techniques_preserve_output(tmp_path, techniques):
    source, output = tmp_path / 'rules.csv', tmp_path / 'previous.yaml'
    source.write_text(f'displayName;Implementation;techniques\nRule;0.75;{techniques}\n')
    output.write_text('existing data')
    with pytest.raises(ValueError, match='technique'):
        manual_excel.convert(source, output)
    assert output.read_text() == 'existing data'


def test_techniques_are_normalized_and_checked_in_the_chosen_domain(tmp_path):
    source, output = tmp_path / 'rules.csv', tmp_path / 'rules.yaml'
    source.write_text("displayName;Implementation;techniques\nRule;0.75;[' t1059.001 ']\n")
    manual_excel.convert(source, output)
    assert yaml.safe_load(output.read_text())[0]['attackTechniqueId'] == 'T1059.001'
    with pytest.raises(ValueError, match='mobile-attack'):
        manual_excel.convert(source, output, domain='mobile-attack')


def test_trailing_empty_cells_in_a_sparse_sheet_stay_empty(tmp_path):
    book = Workbook(write_only=True)
    sheet = book.create_sheet()
    sheet.append(['displayName', 'Implementation', 'techniques'])
    sheet.append(['A', 0.7, "['T1059']"])
    sheet.append(['B', 0.5, None])
    sheet.append(['C', None, None])
    source, output = tmp_path / 'sparse.xlsx', tmp_path / 'rules.yaml'
    book.save(source)
    manual_excel.convert(source, output)
    a, b, c = yaml.safe_load(output.read_text())
    assert a['attackTechniqueId'] == 'T1059'
    assert b['implementation'] == 50 and b['attackTechniqueId'] == ''
    assert 'implementation' not in c  # PRISMA counts it as 0%, and shows it empty


def test_a_date_as_implementation_and_too_many_techniques_are_listed_too():
    rules = pd.DataFrame([
        {'displayName': 'Date', 'Implementation': pd.Timestamp('2026-11-20'), 'techniques': None},
        {'displayName': 'Many', 'Implementation': 0.5, 'techniques': str([f'T{1000 + n}' for n in range(27)])},
    ])
    with pytest.raises(ValueError) as error:
        manual_excel.process_data(rules, 'enterprise-attack')
    assert str(error.value) == '\n'.join([
        'Nothing was converted, because of these rows:',
        'row 2: its Implementation "2026-11-20 00:00:00" is not a fraction from 0 to 1',
        'row 3: it has more than 26 techniques',
    ])


def test_a_list_without_a_needed_column_is_refused():
    rules = pd.DataFrame([{'displayName': 'Rule A', 'Implementation': 0.5}])
    with pytest.raises(ValueError) as error:
        manual_excel.process_data(rules, 'enterprise-attack')
    assert str(error.value) == ('Nothing was converted: the list has no column techniques; '
                                'it needs the columns displayName, Implementation and techniques.')


def test_the_example_file_converts(tmp_path):
    output = tmp_path / 'manual_export.yaml'
    manual_excel.convert(ROOT / 'examples' / 'magma' / 'manual_export.xlsx', output)
    usecases = yaml.safe_load(output.read_text())
    assert len(usecases) == 42
    assert {usecase['domain'] for usecase in usecases} == {'enterprise-attack'}
