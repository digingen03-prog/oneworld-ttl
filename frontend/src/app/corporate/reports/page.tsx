import { PortalReportsView } from '@/components/reports/portal-reports-view';

export default function CorporateReportsPage() {
  return (
    <PortalReportsView
      endpoint="/reports/corporate"
      title="Corporate Travel Expenditure Reports"
      subtitle="Track employee travel spend, airline and route breakdowns, and export corporate reports."
      travellerLabel="Employee"
      csvPrefix="corporate-travel-report"
    />
  );
}
