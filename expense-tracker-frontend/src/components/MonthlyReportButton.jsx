import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import API from "../api/api";
import { useTheme } from "../context/ThemeContext";

const PAGE_SIZE = 100;

async function fetchAllExpenses() {
  const firstPage = await API.get(`/expenses?page=1&limit=${PAGE_SIZE}`);
  const { expenses, totalPages } = firstPage.data;

  if (!Array.isArray(expenses) || !Number.isInteger(totalPages) || totalPages < 0) {
    throw new Error("The expenses response had an unexpected format.");
  }

  const allExpenses = [...expenses];

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await API.get(`/expenses?page=${page}&limit=${PAGE_SIZE}`);

    if (!Array.isArray(response.data.expenses)) {
      throw new Error("The expenses response had an unexpected format.");
    }

    allExpenses.push(...response.data.expenses);
  }

  return allExpenses;
}

function csvCell(value) {
  let cell = value == null ? "" : String(value);

  if (typeof value === "string" && /^\s*[=+\-@]/.test(cell)) {
    cell = `'${cell}`;
  }

  return `"${cell.replace(/"/g, '""')}"`;
}

function MonthlyReportButton() {
  const { theme } = useTheme();
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  const generateReport = async () => {
    setIsGenerating(true);
    setError("");

    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth();
      const monthExpenses = (await fetchAllExpenses())
        .filter((expense) => {
          const date = new Date(expense.date);
          return date.getFullYear() === year && date.getMonth() === month;
        })
        .sort((a, b) => new Date(a.date) - new Date(b.date));

      const totals = monthExpenses.reduce(
        (result, expense) => {
          const amount = Number(expense.amount);
          if (expense.type === "income") result.income += amount;
          if (expense.type === "expense") result.expenses += amount;
          return result;
        },
        { income: 0, expenses: 0 }
      );

      const monthName = new Intl.DateTimeFormat("en", {
        month: "long",
        year: "numeric",
      }).format(now);
      const rows = [
        ["Monthly report", monthName],
        ["Total income", totals.income],
        ["Total expenses", totals.expenses],
        ["Balance", totals.income - totals.expenses],
        [],
        ["Date", "Type", "Category", "Note", "Amount"],
        ...monthExpenses.map((expense) => [
          new Date(expense.date).toISOString().slice(0, 10),
          expense.type,
          expense.category,
          expense.note,
          expense.amount,
        ]),
      ];
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `expense-report-${year}-${String(month + 1).padStart(2, "0")}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reportError) {
      setError(
        reportError.response?.data?.message ||
          reportError.message ||
          "Unable to generate the report."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={generateReport}
        disabled={isGenerating}
        aria-busy={isGenerating}
        className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        style={{ backgroundColor: theme.chartAccent }}
      >
        {isGenerating ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" />
        )}
        {isGenerating ? "Generating..." : "Download monthly report"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}

export default MonthlyReportButton;
