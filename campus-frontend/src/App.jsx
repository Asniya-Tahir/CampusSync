import "./App.css";
import Auth from "./components/Auth";
import RoleDashboard from "./components/Dashboards";
import {
  EventForm,
  ExtensionModal,
  MeetingForm,
  ReassignHodModal,
  RescheduleEventModal,
} from "./components/Forms";
import MaintenancePage from "./components/MaintenancePage";
import NotificationsPage from "./components/NotificationsPage";
import { EventsPage, MeetingsPage, TasksPage, VenuesPage } from "./components/Pages";
import SettingsPage from "./components/SettingsPage";
import Shell from "./components/Shell";
import TimetablesPage from "./components/TimetablesPage";
import UserManagementPage from "./components/UserManagementPage";
import { ConfirmDialog, Toast } from "./components/ui";
import { ROLE_META } from "./lib/roles";
import { useCampus } from "./useCampus";

function Page({ app }) {
  const meta = ROLE_META[app.role];
  const nav = meta.nav.some((n) => n.id === app.nav) ? app.nav : "overview";

  switch (nav) {
    case "events":
      return (
        <EventsPage
          app={app}
          scope={app.role === "Faculty" ? "mine" : app.role === "HOD" ? "department" : "all"}
        />
      );
    case "queue":
      return <EventsPage app={app} scope="queue" />;
    case "meetings":
      return <MeetingsPage app={app} />;
    case "venues":
      return <VenuesPage app={app} />;
    case "maintenance":
      return <MaintenancePage app={app} />;
    case "timetables":
      return <TimetablesPage app={app} />;
    case "users":
      return <UserManagementPage app={app} />;
    case "tasks":
      return <TasksPage app={app} />;
    case "notifications":
      return <NotificationsPage app={app} />;
    case "settings":
      return <SettingsPage app={app} />;
    default:
      return <RoleDashboard app={app} />;
  }
}

export default function App() {
  const app = useCampus();

  if (!app.user) {
    return (
      <>
        <Auth app={app} />
        <Toast toast={app.toastMsg} onClose={() => app.setToastMsg(null)} />
      </>
    );
  }

  const meta = ROLE_META[app.role];
  const close = () => app.setModal(null);

  return (
    <>
      <Shell app={app}>
        <Page app={app} />
      </Shell>

      {app.modal?.type === "event" && meta.canCreateEvent && (
        <EventForm app={app} onClose={close} initialVenue={app.modal.venue} />
      )}
      {app.modal?.type === "meeting" && meta.canCreateMeeting && (
        <MeetingForm app={app} onClose={close} initialMeeting={app.modal.meeting} />
      )}
      {app.modal?.type === "reassign" && (
        <ReassignHodModal app={app} event={app.modal.event} onClose={close} />
      )}
      {app.modal?.type === "reschedule" && (
        <RescheduleEventModal app={app} event={app.modal.event} onClose={close} />
      )}
      {app.modal?.type === "extension" && (
        <ExtensionModal app={app} event={app.modal.event} onClose={close} />
      )}
      {app.dialog && (
        <ConfirmDialog
          key={app.dialog.title}
          dialog={app.dialog}
          onClose={() => app.setDialog(null)}
        />
      )}
      <Toast toast={app.toastMsg} onClose={() => app.setToastMsg(null)} />
    </>
  );
}
