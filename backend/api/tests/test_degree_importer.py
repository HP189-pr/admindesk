from unittest.mock import patch

from django.test import SimpleTestCase

from api.excel_import.importers.base import ImportContext
from api.excel_import.importers.degree_importer import process_row


class DegreeImporterTests(SimpleTestCase):
    @patch("api.excel_import.importers.degree_importer.StudentDegree")
    def test_skips_rows_outside_convocation_26(self, student_degree):
        result = process_row(
            {"dg_sr_no": "1", "enrollment_no": "ENR-1", "convocation_no": 25},
            ImportContext(user=None),
        )

        self.assertEqual(result.status, "skipped")
        student_degree.objects.update_or_create.assert_not_called()

    @patch("api.excel_import.importers.degree_importer.StudentDegree")
    def test_updates_existing_degree_identity(self, student_degree):
        student_degree.objects.update_or_create.return_value = (None, False)

        result = process_row(
            {
                "dg_sr_no": "2",
                "enrollment_no": "ENR-1",
                "convocation_no": 26,
                "degree_name": "BBA Integrated",
                "specialisation": "-",
                "student_name_dg": "Updated Name",
            },
            ImportContext(
                user=None,
                active_fields={
                    "dg_sr_no",
                    "enrollment_no",
                    "convocation_no",
                    "degree_name",
                    "specialisation",
                    "student_name_dg",
                },
            ),
        )

        self.assertEqual(result.status, "updated")
        student_degree.objects.update_or_create.assert_called_once_with(
            convocation_no=26,
            enrollment_no="ENR-1",
            degree_name="BBA Integrated",
            specialisation="-",
            defaults={
                "dg_sr_no": "2",
                "enrollment_no": "ENR-1",
                "convocation_no": 26,
                "degree_name": "BBA Integrated",
                "specialisation": "-",
                "student_name_dg": "Updated Name",
            },
        )

    @patch("api.excel_import.importers.degree_importer.StudentDegree")
    def test_creates_new_convocation_26_degree_identity(self, student_degree):
        student_degree.objects.update_or_create.return_value = (None, True)

        result = process_row(
            {
                "dg_sr_no": "1",
                "enrollment_no": "ENR-1",
                "convocation_no": 26,
                "degree_name": "Student One Degree",
                "specialisation": "General",
                "student_name_dg": "Student One",
            },
            ImportContext(
                user=None,
                active_fields={
                    "dg_sr_no",
                    "enrollment_no",
                    "degree_name",
                    "specialisation",
                    "student_name_dg",
                },
            ),
        )

        self.assertEqual(result.status, "created")
        student_degree.objects.update_or_create.assert_called_once_with(
            convocation_no=26,
            enrollment_no="ENR-1",
            degree_name="Student One Degree",
            specialisation="General",
            defaults={
                "dg_sr_no": "1",
                "enrollment_no": "ENR-1",
                "convocation_no": 26,
                "degree_name": "Student One Degree",
                "specialisation": "General",
                "student_name_dg": "Student One",
            },
        )

    @patch("api.excel_import.importers.degree_importer.StudentDegree")
    def test_keeps_dual_degrees_with_same_enrollment_and_convocation(self, student_degree):
        student_degree.objects.update_or_create.side_effect = [(None, True), (None, True)]

        for dg_sr_no, degree_name in (("1", "BBA Integrated"), ("2", "MBA Integrated")):
            result = process_row(
                {
                    "dg_sr_no": dg_sr_no,
                    "enrollment_no": "ENR-1",
                    "convocation_no": 26,
                    "degree_name": degree_name,
                    "specialisation": "-",
                },
                ImportContext(user=None, active_fields={"dg_sr_no", "degree_name", "specialisation"}),
            )
            self.assertEqual(result.status, "created")

        self.assertEqual(student_degree.objects.update_or_create.call_count, 2)

