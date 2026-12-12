# backend/api/excel_import/importers/degree_importer.py
"""Student degree importer shared by admin and bulk upload flows."""

from ..helpers import clean_cell
from ..validators import field_scope
from ...domain_degree import StudentDegree
from .base import ImportContext, RowImportResult
from .common import normalize_identifier, optional_int, scalar


def process_row(row, context: ImportContext) -> RowImportResult:
    scope = field_scope(row, context.active_fields)
    enrollment_no = clean_cell(scalar(row, "enrollment_no"))
    if not enrollment_no:
        return RowImportResult(status="skipped", message="Missing enrollment_no", ref=normalize_identifier(scalar(row, "dg_sr_no")))

    raw_convocation_no = clean_cell(scalar(row, "convocation_no"))
    try:
        convocation_no = float(raw_convocation_no)
    except (TypeError, ValueError):
        convocation_no = None
    if convocation_no is None or convocation_no != 26 or not convocation_no.is_integer():
        return RowImportResult(
            status="skipped",
            message="Only convocation_no 26 rows can be imported",
            ref=normalize_identifier(scalar(row, "dg_sr_no")) or enrollment_no,
        )

    degree_name = clean_cell(scalar(row, "degree_name"))
    if not degree_name:
        return RowImportResult(
            status="skipped",
            message="Missing degree_name; cannot identify degree record",
            ref=normalize_identifier(scalar(row, "dg_sr_no")) or enrollment_no,
        )

    specialisation = clean_cell(scalar(row, "specialisation"))
    dg_sr_no = normalize_identifier(scalar(row, "dg_sr_no"))
    defaults = {
        "enrollment_no": enrollment_no,
        "convocation_no": 26,
    }
    if dg_sr_no:
        defaults["dg_sr_no"] = dg_sr_no
    for source_name in (
        "student_name_dg",
        "dg_address",
        "dg_contact",
        "institute_name_dg",
        "degree_name",
        "specialisation",
        "seat_last_exam",
        "last_exam_month",
        "class_obtain",
        "course_language",
        "dg_gender",
    ):
        if source_name in scope:
            defaults[source_name] = clean_cell(scalar(row, source_name))
    if "last_exam_year" in scope:
        defaults["last_exam_year"] = optional_int(scalar(row, "last_exam_year"))
    if "dg_rec_no" in scope:
        defaults["dg_rec_no"] = normalize_identifier(scalar(row, "dg_rec_no"))

    _, created = StudentDegree.objects.update_or_create(
        convocation_no=26,
        enrollment_no=enrollment_no,
        degree_name=degree_name,
        specialisation=specialisation,
        defaults=defaults,
    )

    return RowImportResult(
        status="created" if created else "updated",
        message="Created" if created else "Updated",
        ref=dg_sr_no or enrollment_no,
    )