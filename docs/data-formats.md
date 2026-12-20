# PRISMA's files

Use UTF-8 for YAML and CSV files. Examples are in [`examples/`](../examples/) and [`templates/`](../templates/).

| File | Made by | Loaded with |
|---|---|---|
| [DeTT&CT file](#the-dettct-file) (YAML) | The DeTT&CT editor | **Load DeTT&CT YAML**, on the DeTT&CT page |
| [MaGMa file](#the-magma-file) (YAML) | **Save MaGMa YAML** on the MaGMa page, or the Excel converters | **Load MaGMa YAML**, on the MaGMa page |
| [Excel files](#excel-files) | You: the MaGMa template, or a list of rules | `tools/convert_magma_excel.py` or `tools/convert_manual_excel.py`, which turn them into a MaGMa file |

The ATT&CK catalog, which the app loads by itself, is made by `tools/build_attack_catalog.ipynb` (see [architecture.md](architecture.md)).

## The DeTT&CT file

A data source administration file from [DeTT&CT](https://github.com/rabobank-cdc/DeTTECT). PRISMA reads only this:

```yaml
file_type: data-source-administration   # required: other DeTT&CT files are refused
domain: enterprise-attack               # enterprise-attack, mobile-attack or ics-attack
data_sources:
  - data_source_name: Process Creation  # an ATT&CK data component; each name once
    data_source:
      - data_quality:
          device_completeness: 4        # 0 to 5; empty counts as 0
```

- Let one file finish loading before choosing another. A DeTT&CT file updates MaGMa scores as soon as it loads. If you have moved to another page or domain, PRISMA keeps you there.
- Only the **first** entry under `data_source` counts, and only its **device completeness** (see [calculations.md](calculations.md)).
- Data sources that ATT&CK does not know are ignored and listed in a message.
- A file with a problem is refused as a whole, and the visibility you had stays: for example the wrong file type or domain, a data source that appears twice or has no name or data quality, or a device completeness outside 0 to 5.

## The MaGMa file

A YAML list of use cases. **Save MaGMa YAML** writes all domains. **Load MaGMa YAML** waits for the ATT&CK catalog so it can check technique IDs. If the catalog fails to load, use **Retry** to keep your current work.

**Save MaGMa YAML** starts a download in one click. If you have unsaved changes, check that the latest file has arrived in Downloads, then choose **I have the file**. Dismissing the reminder keeps the warning active. If the file is missing, keep the tab open and try Save again. Confirming covers only the latest export. Edits made afterwards stay unsaved.

Save requires at least one user-created or imported row across all domains. If only IN and THR remain, PRISMA explains why there is nothing to download. You can still undo a deletion.

PRISMA replaces only domains with at least one accepted row. Before replacing existing work, it asks for confirmation and shows the accepted and rejected counts for a partial import. Other domains keep their rows, undo history and unsaved changes. If every row fails, nothing changes.

```yaml
- domain: enterprise-attack
  level: 1
  id: DOS
  name: Denial of service
  inImpact: 5
  thrImpact: 0
  outImpact: 95
- domain: enterprise-attack
  level: 2
  id: DOS-1
  name: DDoS detection
  parentIds: [DOS]
- domain: enterprise-attack
  level: 3
  id: DOS-1-A
  name: High traffic volume
  parentIds: [DOS-1]
  attackTechniqueId: T1498
  dataSource: Firewall
  implementation: 90
  effectiveness: 50
```

| Field | Levels | Meaning |
|---|---|---|
| `domain` | All | `enterprise-attack`, `mobile-attack` or `ics-attack` (required) |
| `level` | All | 1, 2 or 3 (required) |
| `id` | All | Unique within the domain (required); a number such as `123` is read as text. Quote IDs and parent IDs such as `'007'` or `'1.10'` to preserve their spelling. Numeric IDs above 9,007,199,254,740,991 in magnitude require quotes |
| `name`, `description` | All | Optional text. Missing values become empty strings. |
| `parentIds` | 2, 3 | The ID of the use case one level up, as a list (one ID without the brackets also works). No parent: leave it out, or `[none]` |
| `inImpact`, `thrImpact`, `outImpact` | 1 | The share of an attack in the IN, THROUGH and OUT phase: 0 to 100, together 100 |
| `attackTechniqueId` | 3 | A technique or sub-technique ID of the domain, or `none` |
| `dataSource` | 3 | Text, such as a log source |
| `visibility`, `implementation`, `effectiveness` | 3 | 0 to 100 |
| `visibilityFromAttackTechniqueOverride` | 3 | For a use case with a technique: `false` (default) takes the visibility from the technique's DeTT&CT visibility, `true` uses `visibility` from the file. Without a technique, `visibility` from the file is always used |

**When loading:**

- First, the whole file is checked: it must be valid YAML, a list of use cases, and contain use cases for at least one supported domain. Otherwise nothing changes.
- A use case with a problem is skipped and listed in the summary: for example a missing or duplicate ID, an ID with a space or a comma or the ID `none` (as in the sheets; spaces around an ID are left out), an unknown domain, level or technique, a percentage that is not a plain number from 0 to 100, a use case that is its own (indirect) parent, or a use case of your own marked `permanent`.
- A parent ID that does not exist, a parent that is not on the level above (it does not count the use case in its scores), more than one parent, or impacts that are filled in but do not add up to 100, is loaded with a warning.
- Repeated parent IDs count once. Deleting a parent removes its links from children in that domain. Undo restores those links. If an edit makes a case its own direct or indirect parent, Save identifies the cycle. Correct a link in that cycle and save again. Automatically generated IDs skip existing IDs and unresolved parent references.
- PRISMA supplies the permanent IN and THR use cases and skips them in the file.
- PRISMA calculates the scores of L1 and L2, the `weight` and the risk itself. **Save MaGMa YAML** also writes the scores and the `weight` (and `impact`, the same as `weight`), for information only; the risk is not saved.
- An empty percentage counts as 0%. A `.nan` from an older version of PRISMA counts as empty.

**Editing cells.** A sorted sheet keeps its row order while you edit a selection. Clicking Save commits the same ID changes as pressing Enter. Plain text pasted into a description stays in that field, including tabs and line breaks. To paste several descriptions as separate rows, copy the cells as a range from PRISMA or a spreadsheet that supplies table data. A block paste starts at the top left of a selected range, even if you selected it backwards. PRISMA ranges preserve indentation and all linked parent IDs. The parent picker still chooses one parent. Cutting Override on a linked rule keeps it enabled if manual Visibility is outside the cut. Undo and Redo act on a pending ID rename as one edit.

Pasting a percentage replaces the whole value. Single cells and ranges accept decimals such as `.5`, `2.` and `72,5%`. A value outside 0–100 or malformed text leaves the previous value in place and shows an error.

**Size:** the sheets are tested with 1,000 L3 rules: typing in them and deleting a whole sheet stay immediate (the browser smoke tests check typing).

## Excel files

Both converters read the saved results of formulas. Recalculate and save the workbook in Excel or LibreOffice before converting it. The MaGMa converter warns when L2 cases have no L1 parent, which can happen when formula results are missing.

Use a separate output file. Both converters reject duplicate input headings and check `.xlsx` input cells for Excel errors before reading values. Empty conversions, invalid fractions, parent cycles and unknown techniques stop before any output is written. Both tools trim technique IDs and check them in uppercase against the selected domain in the bundled ATT&CK catalog. They preserve text identifiers such as `007` and stop before writing if two rules would receive the same ID after splitting by technique. Save legacy `.xls` files as `.xlsx` first.

**The MaGMa template** ([`templates/`](../templates/)) is converted by `tools/convert_magma_excel.py`, which reads three sheets:

| Sheet | Columns |
|---|---|
| L1 UC | L1 Use Case Identifier, Use Case Name, Description, Cumulative IN weight, Cumulative THROUGH weight, OUT weight |
| L2 UC | L2 Use Case Identifier, Use Case Name, Use Case Description, L1 Use Case Identifier |
| L3 UC | Rule Identifier, Technical Use Case Name, Use Case Description, L2 Use Case Identifier, ATT&CK techniques, Log source type, Visibility %, Implementation %, Effectiveness % |

- Fractions (0.95) become percentages (95). An L3 rule with a visibility other than 0 gets `visibilityFromAttackTechniqueOverride: true`.
- Repeated technique IDs on a rule count once, including case variants. A rule with several distinct techniques ("T1059, T1105") becomes one use case per technique, with A, B, … added to its ID and name. Each of them counts in the average of its L2, so the rule counts once per technique, while the template counts it once ([calculations](calculations.md#2-magma-scores)).
- Empty rows, the template's unused instruction row and the IN and THR rows of the L1 sheet are skipped. The business risk list continues across blank rows until the Overall Performance section. A populated L1 risk without an ID stops conversion and reports its row. Even a single parent, note, log source or score (including zero) requires an ID on L2 and L3. Excel errors such as `#N/A` in imported columns on any of the three sheets stop conversion and report the sheet and cell address.

**A list of detection rules** is converted by `tools/convert_manual_excel.py`: a CSV file (separated by `;`) or an Excel file with the columns `displayName`, `Implementation` (a fraction) and `techniques` (a list, such as `['T1059', 'T1105']`). Each rule becomes an L3 use case without a parent, with the IDs UC1, UC2, …, split per technique as above. An empty `Implementation` stays empty (0%). A row without a name, with an `Implementation` that is not a fraction from 0 to 1, or with techniques that are not such a list stops the conversion, with a list of those rows.
