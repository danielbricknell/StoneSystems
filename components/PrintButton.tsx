"use client";

// "Print or Save PDF", as in Jobber's More menu: the browser's print window
// also saves as PDF. Menus and forms are left out (see @media print).
export function PrintButton({ className = "row-menu-item" }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        window.print();
      }}
    >
      Print or Save PDF
    </button>
  );
}
