import { PortalReportsView } from '@/components/reports/portal-reports-view';

export default function AgencyReportsPage() {
  return (
    <PortalReportsView
      endpoint="/reports/agency"
      title="Agency Sales & Booking Reports"
      subtitle="Analyse ticketed bookings, airline/route volume, client bookings, and export statements."
      travellerLabel="Client"
      csvPrefix="agency-sales-report"
    />
  );
}
