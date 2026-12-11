import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getMigrationFilterOptions, getMigrationReport, getMigrationReportRecords } from '../services/migrationservice';

const defaultFilters = {
  year: '',
  exam_year: '',
  institute_code: '',
  mg_status: '',
  subcourse_name: '',
  student_name: '',
};

const emptyFilterOptions = {
  years: [],
  examYears: [],
  instituteCodes: [],
  statuses: [],
  subcourses: [],
};

const RECORD_COLUMNS = [
  { key: 'mg_number', label: 'MG No' },
  { key: 'mg_date', label: 'Migration Date' },
  { key: 'student_name', label: 'Student Name' },
  { key: 'enrollment__enrollment_no', label: 'Enrollment No' },
  { key: 'exam_year', label: 'Exam Year' },
  { key: 'admission_year', label: 'Admission Year' },
  { key: 'institute__institute_code', label: 'Institute Code' },
  { key: 'institute__institute_name', label: 'Institute' },
  { key: 'subcourse__subcourse_name', label: 'Subcourse' },
  { key: 'mg_status', label: 'Status' },
  { key: 'book_no', label: 'Book No' },
  { key: 'pay_rec_no', label: 'Pay Receipt No' },
  { key: 'mg_remark', label: 'Remark' },
];

const getExportFilename = (extension) =>
  `migration_report_${new Date().toISOString().slice(0, 10)}.${extension}`;

const SummaryCard = ({ title, value = 0, sublabel }) => (
  <div className="border rounded-2xl p-4 bg-white shadow-sm">
    <p className="text-sm text-slate-500">{title}</p>
    <p className="text-3xl font-semibold text-slate-900 mt-1">{value.toLocaleString()}</p>
    {sublabel ? <p className="text-xs text-slate-400 mt-1">{sublabel}</p> : null}
  </div>
);

const TableSection = ({ title, columns, rows = [], emptyLabel }) => (
  <div className="bg-white rounded-2xl shadow-sm border">
    <div className="flex items-center justify-between px-4 py-3 border-b">
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <span className="text-xs text-slate-400">{rows.length} rows</span>
    </div>
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className="text-left px-4 py-2 font-medium text-slate-600 border-b">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-400">
                {emptyLabel || 'No data available'}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={`${title}-${idx}`} className="odd:bg-white even:bg-slate-50">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-2 border-b border-slate-100">
                    {col.render ? col.render(row[col.key], row) : (row[col.key] ?? '-')}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>
);

const MigrationReport = () => {
  const [filters, setFilters] = useState(defaultFilters);
  const [filterOptions, setFilterOptions] = useState(emptyFilterOptions);
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    let isMounted = true;

    const loadFilterOptions = async () => {
      setFilterOptionsLoading(true);
      try {
        const data = await getMigrationFilterOptions();
        if (!isMounted) return;
        setFilterOptions({
          years: Array.isArray(data?.years) ? data.years : [],
          examYears: Array.isArray(data?.exam_years) ? data.exam_years : [],
          instituteCodes: Array.isArray(data?.institute_codes) ? data.institute_codes : [],
          statuses: Array.isArray(data?.statuses) ? data.statuses : [],
          subcourses: Array.isArray(data?.subcourses) ? data.subcourses : [],
        });
      } catch {
        if (isMounted) setFilterOptions(emptyFilterOptions);
      } finally {
        if (isMounted) setFilterOptionsLoading(false);
      }
    };

    loadFilterOptions();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    );

    const fetchReport = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getMigrationReport(params, { signal: controller.signal });
        setReport(data);
      } catch (err) {
        if (err.name !== 'CanceledError' && err.name !== 'AbortError') {
          setError(err.response?.data?.detail || 'Unable to load migration report');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchReport();
    return () => controller.abort();
  }, [filters]);

  const topYear = useMemo(() => report?.years?.[0], [report]);
  const topInstitution = useMemo(() => report?.institutions?.[0], [report]);
  const topStatus = useMemo(() => report?.statuses?.[0], [report]);

  const handleInput = (event) => {
    const { name, value } = event.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const resetFilters = () => setFilters(defaultFilters);

  const exportRecords = async (format) => {
    setExporting(true);
    setExportError('');
    try {
      const params = Object.fromEntries(
        Object.entries(filters).filter(([, value]) => String(value || '').trim() !== '')
      );
      const records = await getMigrationReportRecords(params);
      if (!Array.isArray(records)) {
        throw new Error('The server returned an invalid migration record list.');
      }

      const rows = records.map((record) =>
        Object.fromEntries(RECORD_COLUMNS.map(({ key, label }) => [label, record[key] ?? '']))
      );

      if (format === 'xlsx') {
        const workbook = XLSX.utils.book_new();
        const worksheet = XLSX.utils.aoa_to_sheet([
          RECORD_COLUMNS.map(({ label }) => label),
          ...rows.map((row) => RECORD_COLUMNS.map(({ label }) => row[label])),
        ]);
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Migration Records');
        XLSX.writeFile(workbook, getExportFilename('xlsx'));
      } else {
        const document = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
        document.setFontSize(14);
        document.text('Migration Records', 10, 12);
        document.setFontSize(8);
        document.text(`Matching records: ${records.length}`, 10, 18);
        autoTable(document, {
          startY: 23,
          head: [RECORD_COLUMNS.map(({ label }) => label)],
          body: records.map((record) => RECORD_COLUMNS.map(({ key }) => record[key] ?? '')),
          styles: { fontSize: 7, cellPadding: 1.5, overflow: 'linebreak' },
          headStyles: { fillColor: [79, 70, 229] },
          margin: { left: 8, right: 8 },
        });
        document.save(getExportFilename('pdf'));
      }
    } catch (err) {
      console.error('Failed to export migration records:', err);
      setExportError(err.response?.data?.detail || err.message || 'Unable to export migration records.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-50 border rounded-2xl p-4">
        <div className="flex flex-wrap gap-3">
          <div className="flex-1 min-w-[140px]">
            <label className="text-xs text-slate-500">Migration Year</label>
            <select
              name="year"
              value={filters.year}
              onChange={handleInput}
              className="w-full mt-1 px-3 py-2 border rounded-lg"
              disabled={filterOptionsLoading}
            >
              <option value="">All Years</option>
              {filterOptions.years.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="text-xs text-slate-500">Exam Year</label>
            <select
              name="exam_year"
              value={filters.exam_year}
              onChange={handleInput}
              className="w-full mt-1 px-3 py-2 border rounded-lg"
              disabled={filterOptionsLoading}
            >
              <option value="">All Exam Years</option>
              {filterOptions.examYears.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="text-xs text-slate-500">Institute Code</label>
            <select
              name="institute_code"
              value={filters.institute_code}
              onChange={handleInput}
              className="w-full mt-1 px-3 py-2 border rounded-lg"
              disabled={filterOptionsLoading}
            >
              <option value="">All Codes</option>
              {filterOptions.instituteCodes.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="text-xs text-slate-500">Status</label>
            <select
              name="mg_status"
              value={filters.mg_status}
              onChange={handleInput}
              className="w-full mt-1 px-3 py-2 border rounded-lg"
              disabled={filterOptionsLoading}
            >
              <option value="">All Statuses</option>
              {filterOptions.statuses.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-slate-500">Subcourse</label>
            <select
              name="subcourse_name"
              value={filters.subcourse_name}
              onChange={handleInput}
              className="w-full mt-1 px-3 py-2 border rounded-lg"
              disabled={filterOptionsLoading}
            >
              <option value="">All Subcourses</option>
              {filterOptions.subcourses.map((subcourse) => (
                <option key={subcourse} value={subcourse}>{subcourse}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="text-xs text-slate-500">Student Name</label>
            <input
              name="student_name"
              type="search"
              value={filters.student_name}
              onChange={handleInput}
              placeholder="Search student name"
              className="w-full mt-1 px-3 py-2 border rounded-lg"
            />
          </div>
          <div className="flex items-end">
            <button type="button" onClick={resetFilters} className="px-4 py-2 rounded-lg border bg-white text-sm">
              Reset
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Filters refresh the migration report automatically.
            {filterOptionsLoading ? ' Loading filter lists…' : ''}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => exportRecords('pdf')}
              disabled={exporting || loading}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 disabled:opacity-50"
            >
              {exporting ? 'Preparing…' : 'Export PDF'}
            </button>
            <button
              type="button"
              onClick={() => exportRecords('xlsx')}
              disabled={exporting || loading}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 disabled:opacity-50"
            >
              {exporting ? 'Preparing…' : 'Export Excel'}
            </button>
          </div>
        </div>
      </div>

      {exportError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {exportError}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-slate-500">
          Generating report…
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {report && !loading && !error ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <SummaryCard title="Total Migrations" value={report.overall_total || 0} />
            <SummaryCard title="Year Buckets" value={report.years?.length || 0} sublabel={topYear ? `Top: ${topYear.year}` : undefined} />
            <SummaryCard title="Institutions" value={report.institutions?.length || 0} sublabel={topInstitution ? `${topInstitution.institute_code} - ${topInstitution.institute_name || ''}` : undefined} />
            <SummaryCard title="Statuses" value={report.statuses?.length || 0} sublabel={topStatus?.mg_status} />
          </div>

          <TableSection
            title="Year-wise Summary"
            columns={[
              { key: 'year', label: 'Year' },
              { key: 'total', label: 'Migration Count', render: (val) => (val || 0).toLocaleString() },
            ]}
            rows={report.years || []}
            emptyLabel="No migration rows match the current filters"
          />

          <TableSection
            title="Institution-wise Summary"
            columns={[
              { key: 'institute_code', label: 'Institute Code' },
              { key: 'institute_name', label: 'Institute Name' },
              { key: 'total', label: 'Migration Count', render: (val) => (val || 0).toLocaleString() },
            ]}
            rows={report.institutions || []}
            emptyLabel="No institutions match the current filters"
          />

          <TableSection
            title="Status Summary"
            columns={[
              { key: 'mg_status', label: 'Status' },
              { key: 'total', label: 'Migration Count', render: (val) => (val || 0).toLocaleString() },
            ]}
            rows={report.statuses || []}
            emptyLabel="No status data for the current slice"
          />

          <TableSection
            title="Subcourse Summary"
            columns={[
              { key: 'subcourse_name', label: 'Subcourse' },
              { key: 'total', label: 'Migration Count', render: (val) => (val || 0).toLocaleString() },
            ]}
            rows={report.subcourses || []}
            emptyLabel="No subcourse data for the current slice"
          />

          <TableSection
            title="Institute × Year Matrix"
            columns={[
              { key: 'institute_code', label: 'Institute Code' },
              { key: 'institute_name', label: 'Institute Name' },
              { key: 'year', label: 'Year' },
              { key: 'total', label: 'Migrations', render: (val) => (val || 0).toLocaleString() },
            ]}
            rows={report.institute_year || []}
            emptyLabel="No institute/year combinations for the current filters"
          />
        </div>
      ) : null}
    </div>
  );
};

export default MigrationReport;
