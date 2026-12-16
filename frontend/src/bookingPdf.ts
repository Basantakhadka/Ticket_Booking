import { jsPDF } from "jspdf";
import type { BookingDetails } from "./api/client";
import { COUNTRIES } from "./countries";
import { usd } from "./format";

export function downloadBookingPdf(b: BookingDetails) {
  const doc = new jsPDF();
  const ref = b.bookingId.slice(0, 8).toUpperCase();
  const country = COUNTRIES.find((c) => c.code === b.customer.country)?.name ?? b.customer.country;
  let y = 24;

  doc.setFontSize(22);
  doc.text("Concert Tickets", 20, y);
  y += 8;
  doc.setFontSize(11);
  doc.setTextColor(110);
  doc.text("Booking confirmation", 20, y);
  doc.setTextColor(0);

  y += 16;
  const row = (label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.text(label, 20, y);
    doc.setFont("helvetica", "normal");
    doc.text(value, 70, y);
    y += 8;
  };
  row("Confirmation", ref);
  row("Booked on", new Date(b.createdAt).toLocaleString());
  row("Name", b.customer.name);
  row("Email", b.customer.email);
  row("Phone", b.customer.phone);
  row("Country", country);

  y += 6;
  doc.setFont("helvetica", "bold");
  doc.text("Tickets", 20, y);
  doc.text("Qty", 120, y);
  doc.text("Amount", 190, y, { align: "right" });
  doc.line(20, y + 2, 190, y + 2);
  y += 10;
  doc.setFont("helvetica", "normal");
  for (const i of b.items) {
    doc.text(i.name, 20, y);
    doc.text(String(i.quantity), 120, y);
    doc.text(usd(i.quantity * i.priceCents), 190, y, { align: "right" });
    y += 8;
  }

  doc.line(20, y, 190, y);
  y += 9;
  doc.setFont("helvetica", "bold");
  doc.text("Total paid", 20, y);
  doc.text(usd(b.totalCents), 190, y, { align: "right" });

  doc.save(`booking-${ref}.pdf`);
}
