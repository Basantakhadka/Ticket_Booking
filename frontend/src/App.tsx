import { Navigate, Route, Routes } from "react-router-dom";
import { ConfirmBookingPage } from "./pages/ConfirmBookingPage";
import { ConfirmationPage } from "./pages/ConfirmationPage";
import { TicketsPage } from "./pages/TicketsPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<TicketsPage />} />
      <Route path="/confirm" element={<ConfirmBookingPage />} />
      <Route path="/booking/:id" element={<ConfirmationPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
