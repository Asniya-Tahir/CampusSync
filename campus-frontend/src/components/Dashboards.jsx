import AdminDashboard from "./dashboards/AdminDashboard";
import CoordinatorDashboard from "./dashboards/CoordinatorDashboard";
import FacultyDashboard from "./dashboards/FacultyDashboard";
import HodDashboard from "./dashboards/HodDashboard";
import MaintenanceDashboard from "./dashboards/MaintenanceDashboard";

export default function RoleDashboard({ app }) {
  switch (app.role) {
    case "Coordinator":
      return <CoordinatorDashboard app={app} />;
    case "HOD":
      return <HodDashboard app={app} />;
    case "Admin":
      return <AdminDashboard app={app} />;
    case "Maintenance":
      return <MaintenanceDashboard app={app} />;
    default:
      return <FacultyDashboard app={app} />;
  }
}
