export function normalizeRole(value = "") {
  const r = String(value).toLowerCase();
  if (r.includes("admin")) return "Admin";
  if (r.includes("hod") || r.includes("head")) return "HOD";
  if (r.includes("coordinator")) return "Coordinator";
  if (r.includes("maintenance") || r.includes("support")) return "Maintenance";
  return "Faculty";
}

const overview = { id: "overview", label: "Dashboard", icon: "grid" };
const meetings = { id: "meetings", label: "Meetings", icon: "users" };
const venues = { id: "venues", label: "Venues", icon: "building" };
const maintenance = { id: "maintenance", label: "Maintenance Requests", icon: "wrench" };
const timetables = { id: "timetables", label: "Timetables", icon: "table" };
const notifications = { id: "notifications", label: "Notifications", icon: "bell" };
const settings = { id: "settings", label: "Settings", icon: "sliders" };

export const ROLE_META = {
  Faculty: {
    label: "Faculty",
    short: "FAC",
    tone: "indigo",
    tagline: "Request venues, track multi-stage approvals & schedule faculty meetings.",
    summary: "Request events and venues, and call meetings.",
    canCreateEvent: true,
    canCreateMeeting: true,
    nav: [
      overview,
      { id: "events", label: "My Events", icon: "calendar" },
      meetings,
      venues,
      maintenance,
      timetables,
      notifications,
      settings,
    ],
  },
  Coordinator: {
    label: "Coordinator",
    short: "CRD",
    tone: "amber",
    tagline: "Screen incoming requests, catch venue clashes & forward verified bookings.",
    summary: "Review requests and check for venue clashes.",
    canCreateEvent: true,
    canCreateMeeting: true,
    stage: "coordinator_review",
    nav: [
      overview,
      { id: "queue", label: "Review Queue", icon: "clipboard" },
      { id: "events", label: "All Events", icon: "calendar" },
      meetings,
      venues,
      timetables,
      notifications,
      settings,
    ],
  },
  HOD: {
    label: "Head of Department",
    short: "HOD",
    tone: "violet",
    tagline: "Review department proposals, approve verified schedules & oversee turnout.",
    summary: "Approve or reject events for your department.",
    canCreateEvent: false,
    canCreateMeeting: true,
    stage: "hod_review",
    nav: [
      overview,
      { id: "queue", label: "Approvals", icon: "check" },
      { id: "events", label: "Dept. Events", icon: "calendar" },
      meetings,
      venues,
      timetables,
      notifications,
      settings,
    ],
  },
  Admin: {
    label: "Administrator",
    short: "ADM",
    tone: "green",
    tagline: "Institution-wide visibility across departments, venues, faculty & pipelines.",
    summary: "Oversee people, venues and every request.",
    canCreateEvent: false,
    canCreateMeeting: true,
    nav: [
      overview,
      { id: "events", label: "All Events", icon: "calendar" },
      meetings,
      venues,
      timetables,
      { id: "users", label: "User Management", icon: "shield" },
      notifications,
      settings,
    ],
  },
  Maintenance: {
    label: "Maintenance",
    short: "MNT",
    tone: "cyan",
    tagline: "Manage venue maintenance requests, equipment setup checklists & venue readiness.",
    summary: "Process venue maintenance requests and prepare event setups.",
    canCreateEvent: false,
    canCreateMeeting: false,
    nav: [
      overview,
      maintenance,
      { id: "tasks", label: "Setup Checklists", icon: "clipboard" },
      venues,
      timetables,
      notifications,
      settings,
    ],
  },
};

export const SIGNUP_ROLES = ["Faculty"];
