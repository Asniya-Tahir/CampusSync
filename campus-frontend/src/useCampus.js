import { useCallback, useEffect, useState } from "react";
import { clearSession, getSession, getToken, request, saveSession } from "./lib/api";
import { demoUsers, seedEvents } from "./lib/data";
import { buildTasks } from "./lib/events";
import { normalizeRole } from "./lib/roles";
import { normalizeDate, readJSON, uid, writeJSON } from "./lib/utils";

function useStored(key, makeDefault) {
  const load = () => {
    const saved = readJSON(key, null);
    return saved ?? makeDefault();
  };
  const [state, setState] = useState(() => ({ key, value: load() }));

  let current = state;
  if (state.key !== key) {
    current = { key, value: load() };
    setState(current);
  }

  const set = useCallback(
    (updater) => {
      setState((prev) => {
        const base = prev.key === key ? prev : { key, value: load() };
        const value = typeof updater === "function" ? updater(base.value) : updater;
        writeJSON(key, value);
        return { key, value };
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  return [current.value, set];
}

const asList = (value) => (Array.isArray(value) ? value : []);

function normalizeMeeting(m) {
  return {
    ...m,
    id: m.meeting_id ?? m.id,
    date: normalizeDate(m.meeting_date_str ?? m.meeting_date ?? m.date),
    startTime: String(m.start_time ?? m.startTime ?? "").slice(0, 5),
    endTime: String(m.end_time ?? m.endTime ?? "").slice(0, 5),
    venue: m.venue_name ?? m.venue ?? "",
    organizerName: m.organizer_name ?? m.organizerName ?? "",
    description: m.agenda ?? m.description ?? "",
    status: m.status || "Pending",
    invitations: asList(m.invitations),
    myResponse: m.my_response || null,
  };
}

function normalizeSetupTask(sr) {
  const reqs = Array.isArray(sr.requirements) ? sr.requirements : [];
  const label = sr.setup_description || (reqs.length ? reqs.join(", ") : "Prepare venue layout");
  return {
    id: sr.setup_request_id,
    setupRequestId: sr.setup_request_id,
    bookingId: sr.booking_id,
    eventId: sr.event_id,
    eventTitle: sr.event_title || "Scheduled Event",
    venue: sr.venue_name || "",
    date: normalizeDate(sr.event_date_str ?? sr.booking_date),
    start: String(sr.start_time || "").slice(0, 5),
    end: String(sr.end_time || "").slice(0, 5),
    item: label,
    status: sr.status || "Pending",
    done: sr.status === "Completed" || sr.status === "Ready",
    assignedTo: sr.assigned_to,
    assignedToName: sr.assigned_to_name || "Unassigned",
    remarks: sr.remarks || "",
  };
}

function initialNavFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("nav") || "overview";
  } catch {
    return "overview";
  }
}

export function useCampus() {
  const [user, setUser] = useState(getSession);
  const demo = Boolean(user?.demo);
  const hasLiveToken = Boolean(user && !demo && getToken());
  const role = normalizeRole(user?.role);

  const [api, setApi] = useState("checking");
  const [venues, setVenues] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [hods, setHods] = useState([]);
  const [maintenanceStaff, setMaintenanceStaff] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [liveMeetings, setLiveMeetings] = useState([]);
  const [liveEvents, setLiveEvents] = useState([]);
  const [liveSetupTasks, setLiveSetupTasks] = useState([]);
  const [liveMaintenanceRequests, setLiveMaintenanceRequests] = useState([]);

  // Notifications & preferences (persisted in PostgreSQL when authenticated)
  const [liveNotices, setLiveNotices] = useState([]);
  const [liveUnread, setLiveUnread] = useState(0);
  const [preferences, setPreferences] = useState(null);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [notificationRules, setNotificationRules] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);

  // Demo-only fallback storage
  const [demoEvents, setDemoEvents] = useStored("campussync:demo:events", seedEvents);
  const [demoTasks, setDemoTasks] = useStored("campussync:demo:tasks", () =>
    seedEvents().filter((e) => e.status === "approved").flatMap(buildTasks)
  );
  const [demoNotices, setDemoNotices] = useState([]);
  const [demoMeetings, setDemoMeetings] = useState([]);
  const [demoMaintenanceRequests, setDemoMaintenanceRequests] = useState([]);

  const [nav, setNav] = useState(initialNavFromUrl);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [dark, setDark] = useState(() => readJSON("campussync:dark", false));

  const events = demo ? demoEvents : liveEvents;
  const tasks = demo ? demoTasks : liveSetupTasks;
  const maintenanceRequests = demo ? demoMaintenanceRequests : liveMaintenanceRequests;
  const meetings = demo ? demoMeetings : liveMeetings;
  const notices = demo ? demoNotices : liveNotices;
  const unread = demo ? demoNotices.filter((n) => !n.is_read).length : liveUnread;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    writeJSON("campussync:dark", dark);
  }, [dark]);

  const toast = useCallback((message, tone = "ok") => {
    setToastMsg({ id: uid(), message, tone });
  }, []);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const timer = setTimeout(() => setToastMsg(null), 4500);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  /* ---------- loaders ---------- */
  const loadMeetings = useCallback(async () => {
    if (!hasLiveToken) return;
    const data = await request("/api/meetings");
    setLiveMeetings(asList(data).map(normalizeMeeting));
  }, [hasLiveToken]);

  const loadEvents = useCallback(async () => {
    if (!hasLiveToken) return;
    const data = await request("/api/events");
    setLiveEvents(asList(data));
  }, [hasLiveToken]);

  const loadSetupTasks = useCallback(async () => {
    if (!hasLiveToken) return;
    const data = await request("/api/setup-requests");
    setLiveSetupTasks(asList(data).map(normalizeSetupTask));
  }, [hasLiveToken]);

  const loadMaintenanceRequests = useCallback(async () => {
    if (!hasLiveToken) return;
    const data = await request("/api/maintenance-requests");
    setLiveMaintenanceRequests(asList(data));
  }, [hasLiveToken]);

  const loadNotifications = useCallback(async () => {
    if (!hasLiveToken) return;
    const data = await request("/api/notifications?limit=100");
    setLiveNotices(asList(data?.notifications));
    setLiveUnread(Number(data?.unread || 0));
  }, [hasLiveToken]);

  const loadPreferences = useCallback(async () => {
    if (!hasLiveToken) return;
    const [prefData, rulesData, logsData] = await Promise.allSettled([
      request("/api/notifications/preferences"),
      request("/api/notification-rules"),
      request("/api/notifications/email-logs"),
    ]);
    if (prefData.status === "fulfilled") {
      setPreferences(prefData.value?.preferences || null);
      setSmtpConfigured(Boolean(prefData.value?.smtpConfigured));
    }
    if (rulesData.status === "fulfilled") {
      setNotificationRules(asList(rulesData.value?.rules));
    }
    if (logsData.status === "fulfilled") {
      setEmailLogs(asList(logsData.value?.logs));
    }
  }, [hasLiveToken]);

  const loadAll = useCallback(async () => {
    setApi("checking");
    const baseCalls = [
      request("/api/venues"),
      request("/api/departments"),
      request("/api/faculty"),
    ];
    const [v, d, f] = await Promise.allSettled(baseCalls);
    setApi(v.status === "fulfilled" && d.status === "fulfilled" ? "online" : "offline");
    if (v.status === "fulfilled") setVenues(asList(v.value));
    if (d.status === "fulfilled") setDepartments(asList(d.value));
    if (f.status === "fulfilled") setFaculty(asList(f.value));

    if (hasLiveToken) {
      const authCalls = [
        request("/api/auth/me"),
        request("/api/events"),
        request("/api/hods"),
        request("/api/setup-requests"),
        request("/api/notifications?limit=100"),
        request("/api/notifications/preferences"),
        request("/api/notification-rules"),
        request("/api/notifications/email-logs"),
        request("/api/maintenance-staff"),
        request("/api/meetings"),
        request("/api/maintenance-requests"),
      ];
      if (["Admin", "Coordinator", "HOD"].includes(role)) {
        authCalls.push(request("/api/users"));
      }
      const results = await Promise.allSettled(authCalls);
      if (results[0].status === "fulfilled" && results[0].value?.user) {
        setUser(results[0].value.user);
      }
      if (results[1].status === "fulfilled") setLiveEvents(asList(results[1].value));
      if (results[2].status === "fulfilled") setHods(asList(results[2].value));
      if (results[3].status === "fulfilled") setLiveSetupTasks(asList(results[3].value).map(normalizeSetupTask));
      if (results[4].status === "fulfilled") {
        setLiveNotices(asList(results[4].value?.notifications));
        setLiveUnread(Number(results[4].value?.unread || 0));
      }
      if (results[5].status === "fulfilled") {
        setPreferences(results[5].value?.preferences || null);
        setSmtpConfigured(Boolean(results[5].value?.smtpConfigured));
      }
      if (results[6].status === "fulfilled") setNotificationRules(asList(results[6].value?.rules));
      if (results[7].status === "fulfilled") setEmailLogs(asList(results[7].value?.logs));
      if (results[8].status === "fulfilled") setMaintenanceStaff(asList(results[8].value));
      if (results[9].status === "fulfilled") setLiveMeetings(asList(results[9].value).map(normalizeMeeting));
      if (results[10].status === "fulfilled") setLiveMaintenanceRequests(asList(results[10].value));
      if (results[11] && results[11].status === "fulfilled") setDirectoryUsers(asList(results[11].value));
    }
  }, [hasLiveToken, role]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAll();
  }, [loadAll]);

  // Background poll notifications every 25s for live users
  useEffect(() => {
    if (!hasLiveToken) return undefined;
    const timer = setInterval(() => {
      loadNotifications().catch(() => {});
    }, 25000);
    return () => clearInterval(timer);
  }, [hasLiveToken, loadNotifications]);

  /* ---------- auth ---------- */
  const startSession = useCallback((nextUser, token, remember) => {
    saveSession(nextUser, token, remember);
    setUser(nextUser);
    setNav(initialNavFromUrl());
    setSearch("");
    setModal(null);
  }, []);

  const finishAuth = useCallback(
    (data, remember) => {
      if (!data?.user) throw new Error("The server sent an unexpected response.");
      startSession(data.user, data.token, remember);
    },
    [startSession]
  );

  const signIn = useCallback(
    async ({ email, password, remember }) => {
      const data = await request("/api/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      finishAuth(data, remember);
    },
    [finishAuth]
  );

  const signUp = useCallback(
    async ({ fullName, email, password, confirmPassword, departmentId }) => {
      const data = await request("/api/auth/register", {
        method: "POST",
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
          department_id: departmentId ? Number(departmentId) : null,
        },
      });
      finishAuth(data, true);
    },
    [finishAuth]
  );

  const enterDemo = useCallback(
    (demoRole) => startSession({ ...demoUsers[demoRole], demo: true }, null, false),
    [startSession]
  );

  const signOut = useCallback(
    ({ silent = false } = {}) => {
      clearSession();
      setUser(null);
      setLiveEvents([]);
      setLiveMeetings([]);
      setLiveSetupTasks([]);
      setLiveMaintenanceRequests([]);
      setLiveNotices([]);
      setLiveUnread(0);
      setDirectoryUsers([]);
      setPreferences(null);
      setNav("overview");
      setSearch("");
      setModal(null);
      setDialog(null);
      if (!silent) {
        toast("You have been logged out successfully.");
      }
    },
    [toast]
  );

  useEffect(() => {
    const onExpired = () => {
      signOut({ silent: true });
      toast("Your session expired. Please sign in again.", "warn");
    };
    window.addEventListener("campussync:auth-expired", onExpired);
    return () => window.removeEventListener("campussync:auth-expired", onExpired);
  }, [signOut, toast]);

  /* ---------- notifications & preferences ---------- */
  const markNotificationRead = useCallback(
    async (notificationId) => {
      if (demo) {
        setDemoNotices((prev) =>
          prev.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
        );
        return;
      }
      await request(`/api/notifications/${notificationId}/read`, { method: "PATCH" });
      setLiveNotices((prev) =>
        prev.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
      );
      setLiveUnread((u) => Math.max(0, u - 1));
    },
    [demo]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (demo) {
      setDemoNotices((prev) => prev.map((n) => ({ ...n, is_read: true })));
      return;
    }
    await request("/api/notifications/read-all", { method: "POST" });
    setLiveNotices((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setLiveUnread(0);
    toast("All notifications marked as read.");
  }, [demo, toast]);

  const savePreferences = useCallback(
    async (patch) => {
      if (demo) {
        toast("Sign in with a real account to save notification preferences.", "warn");
        return;
      }
      const data = await request("/api/notifications/preferences", {
        method: "PUT",
        body: patch,
      });
      setPreferences(data.preferences);
      setSmtpConfigured(Boolean(data.smtpConfigured));
      toast("Notification preferences saved.");
    },
    [demo, toast]
  );

  const saveNotificationRule = useCallback(
    async (ruleKey, patch) => {
      const data = await request(`/api/notification-rules/${ruleKey}`, {
        method: "PUT",
        body: patch,
      });
      setNotificationRules((prev) =>
        prev.map((r) => (r.rule_key === ruleKey ? data.rule : r))
      );
      toast("Reminder rule updated.");
    },
    [toast]
  );

  const runReminderSweep = useCallback(async () => {
    const data = await request("/api/reminders/run", { method: "POST" });
    await Promise.all([loadNotifications(), loadPreferences()]);
    toast(
      `Reminder sweep ran: ${data?.summary?.pending?.sent || 0} approval reminders, ${
        data?.summary?.upcoming?.sent || 0
      } upcoming event reminders.`
    );
  }, [loadNotifications, loadPreferences, toast]);

  /* ---------- events & approvals ---------- */
  const userDepartment =
    user?.department_name ||
    departments.find((d) => String(d.department_id) === String(user?.department_id))
      ?.department_name ||
    "";

  const createEvent = useCallback(
    async (form) => {
      if (demo) {
        const event = {
          id: uid(),
          title: form.title.trim(),
          type: form.type === "Other" ? form.otherType.trim() || "Other" : form.type,
          department: form.department,
          date: form.date,
          start: form.start,
          end: form.end,
          venue: form.venue,
          requirements: form.requirements,
          otherRequirements: form.otherRequirements.trim(),
          expectedParticipants:
            form.expectedParticipants === "" ? null : Number(form.expectedParticipants),
          participantType: form.participantType,
          participantDepartments: form.participantDepartments,
          participantYears: form.participantYears,
          invitedStudents: form.invitedStudents.trim(),
          customAudience: form.customAudience.trim(),
          participationMethod: form.participationMethod,
          ownerId: user.user_id,
          ownerName: user.full_name,
          status: "coordinator_review",
          createdAt: Date.now(),
          history: [{ at: Date.now(), by: user.full_name, role, action: "Submitted for review" }],
        };
        setDemoEvents((prev) => [event, ...prev]);
        toast("Preview event added.");
        return;
      }

      const venueObj = venues.find((v) => v.venue_name === form.venue);
      const deptObj = departments.find((d) => d.department_name === form.department);
      await request("/api/events", {
        method: "POST",
        body: {
          ...form,
          venueId: venueObj?.venue_id,
          departmentId: deptObj?.department_id,
        },
      });
      await Promise.all([loadEvents(), loadNotifications()]);
      toast("Event created. Your department HOD has been notified.");
    },
    [demo, user, role, venues, departments, setDemoEvents, loadEvents, loadNotifications, toast]
  );

  const decideEvent = useCallback(
    async (id, action, remarksOrExtra = "") => {
      const extra =
        typeof remarksOrExtra === "string" ? { remarks: remarksOrExtra } : remarksOrExtra || {};
      if (demo) {
        const nextStatus = {
          forward: "hod_review",
          approve: "approved",
          reject: "rejected",
          request_changes: "changes_requested",
        }[action];
        setDemoEvents((prev) =>
          prev.map((e) =>
            e.id === id
              ? {
                  ...e,
                  status: nextStatus || e.status,
                  decisionNote: extra.remarks || e.decisionNote,
                }
              : e
          )
        );
        toast("Decision saved in preview.");
        return;
      }

      await request(`/api/events/${id}/decide`, {
        method: "PATCH",
        body: {
          action,
          remarks: extra.remarks || "",
          newHodId: extra.newHodId,
        },
      });
      await Promise.all([loadEvents(), loadSetupTasks(), loadNotifications()]);
      toast("Workflow updated and notifications dispatched.");
    },
    [demo, setDemoEvents, loadEvents, loadSetupTasks, loadNotifications, toast]
  );

  const rescheduleEvent = useCallback(
    async (id, patch) => {
      if (demo) return;
      await request(`/api/events/${id}/schedule`, {
        method: "PATCH",
        body: patch,
      });
      await Promise.all([loadEvents(), loadSetupTasks(), loadNotifications()]);
      toast("Event schedule updated.");
    },
    [demo, loadEvents, loadSetupTasks, loadNotifications, toast]
  );

  const requestExtension = useCallback(
    async (id, newEndTime) => {
      if (demo) return;
      await request(`/api/events/${id}/extension`, {
        method: "POST",
        body: { newEndTime },
      });
      await Promise.all([loadEvents(), loadNotifications()]);
      toast("Event extended successfully.");
    },
    [demo, loadEvents, loadNotifications, toast]
  );

  const withdrawEvent = useCallback(
    async (id) => {
      if (demo) {
        setDemoEvents((prev) => prev.filter((e) => e.id !== id));
        setDemoTasks((prev) => prev.filter((t) => t.eventId !== id));
        toast("Event withdrawn.");
        return;
      }
      await request(`/api/events/${id}`, { method: "DELETE" });
      await Promise.all([loadEvents(), loadSetupTasks(), loadNotifications()]);
      toast("Event and booking cancelled.");
    },
    [demo, setDemoEvents, setDemoTasks, loadEvents, loadSetupTasks, loadNotifications, toast]
  );

  /* ---------- maintenance setup tasks ---------- */
  const toggleTask = useCallback(
    async (taskOrId, nextStatus, remarks) => {
      if (demo) {
        setDemoTasks((prev) =>
          prev.map((t) => (t.id === taskOrId ? { ...t, done: !t.done } : t))
        );
        return;
      }
      const id = typeof taskOrId === "object" ? taskOrId.setupRequestId : taskOrId;
      const status = nextStatus || (taskOrId?.done ? "Pending" : "Completed");
      await request(`/api/setup-requests/${id}`, {
        method: "PATCH",
        body: { status, ...(remarks !== undefined ? { remarks } : {}) },
      });
      await Promise.all([loadSetupTasks(), loadNotifications()]);
      toast(`Setup task marked ${status}.`);
    },
    [demo, setDemoTasks, loadSetupTasks, loadNotifications, toast]
  );

  const assignSetupTask = useCallback(
    async (setupRequestId, assignedTo) => {
      await request(`/api/setup-requests/${setupRequestId}`, {
        method: "PATCH",
        body: { assigned_to: Number(assignedTo) },
      });
      await Promise.all([loadSetupTasks(), loadNotifications()]);
      toast("Maintenance staff reassigned and notified.");
    },
    [loadSetupTasks, loadNotifications, toast]
  );

  /* ---------- meetings ---------- */
  const createMeeting = useCallback(
    async (form) => {
      if (demo) {
        const venue = venues.find((v) => String(v.venue_id) === String(form.venue));
        setDemoMeetings((prev) => [
          {
            id: uid(),
            title: form.title.trim(),
            description: form.description.trim(),
            date: form.date,
            startTime: form.startTime,
            endTime: form.endTime,
            venue: venue?.venue_name || "",
            status: "Pending",
            organizerName: user.full_name,
            invitations: [],
          },
          ...prev,
        ]);
        toast("Meeting added to preview. Sign in to save and notify invitees.");
        return;
      }
      await request("/api/meetings", {
        method: "POST",
        body: {
          ...form,
          venue_id: Number(form.venue),
          department_id: user.department_id,
        },
      });
      await Promise.all([loadMeetings(), loadNotifications()]);
      toast("Meeting created and invitations sent.");
    },
    [demo, venues, user, loadMeetings, loadNotifications, toast]
  );

  const respondMeeting = useCallback(
    async (meetingId, response_status) => {
      await request(`/api/meetings/${meetingId}/respond`, {
        method: "PATCH",
        body: { response_status },
      });
      await Promise.all([loadMeetings(), loadNotifications()]);
      toast(`Meeting ${response_status.toLowerCase()}.`);
    },
    [loadMeetings, loadNotifications, toast]
  );

  const updateMeeting = useCallback(
    async (meetingId, patch) => {
      await request(`/api/meetings/${meetingId}`, {
        method: "PATCH",
        body: patch,
      });
      await Promise.all([loadMeetings(), loadNotifications()]);
      toast(patch.status === "Cancelled" ? "Meeting cancelled." : "Meeting updated.");
    },
    [loadMeetings, loadNotifications, toast]
  );

  const refreshDirectory = useCallback(async () => {
    if (!hasLiveToken) return;
    const calls = [request("/api/faculty"), request("/api/hods"), request("/api/maintenance-staff")];
    if (["Admin", "Coordinator", "HOD"].includes(role)) {
      calls.push(request("/api/users"));
    }
    const [f, h, ms, u] = await Promise.allSettled(calls);
    if (f.status === "fulfilled") setFaculty(asList(f.value));
    if (h.status === "fulfilled") setHods(asList(h.value));
    if (ms.status === "fulfilled") setMaintenanceStaff(asList(ms.value));
    if (u && u.status === "fulfilled") setDirectoryUsers(asList(u.value));
  }, [hasLiveToken, role]);

  const updateUserRole = useCallback(
    async (userId, { role: nextRole, department_id }) => {
      const data = await request(`/api/users/${userId}/role`, {
        method: "PATCH",
        body: {
          role: nextRole,
          ...(department_id !== undefined ? { department_id } : {}),
        },
      });
      await refreshDirectory();
      toast(data.message || "User role updated.");
      return data.user;
    },
    [refreshDirectory, toast]
  );

  const provisionUser = useCallback(
    async (payload) => {
      const data = await request("/api/users", {
        method: "POST",
        body: payload,
      });
      await refreshDirectory();
      toast(data.message || "Account created.");
      return data.user;
    },
    [refreshDirectory, toast]
  );

  const updateUser = useCallback(
    async (userId, payload) => {
      const data = await request(`/api/users/${userId}`, {
        method: "PATCH",
        body: payload,
      });
      await refreshDirectory();
      toast(data.message || "User account updated.");
      return data.user;
    },
    [refreshDirectory, toast]
  );

  const createMaintenanceRequest = useCallback(
    async (payload) => {
      if (demo) {
        const venue = venues.find((v) => Number(v.venue_id) === Number(payload.venue_id));
        setDemoMaintenanceRequests((prev) => [
          {
            request_id: uid(),
            venue_id: Number(payload.venue_id),
            venue_name: venue?.venue_name || "Campus Venue",
            venue_location: venue?.location || "",
            venue_type: venue?.venue_type || "",
            title: payload.title,
            issue_category: payload.issue_category || "General Maintenance",
            priority: payload.priority || "Normal",
            description: payload.description,
            status: "Pending",
            requester_name: user.full_name,
            history: [{ at: new Date().toISOString(), by: user.full_name, role: user.role, action: "Pending", note: payload.description }],
          },
          ...prev,
        ]);
        toast("Maintenance request added to local demo preview.");
        return;
      }
      await request("/api/maintenance-requests", {
        method: "POST",
        body: payload,
      });
      await Promise.all([loadMaintenanceRequests(), loadNotifications()]);
      toast("Maintenance request submitted and Maintenance team notified.");
    },
    [demo, venues, user, loadMaintenanceRequests, loadNotifications, toast]
  );

  const updateMaintenanceRequest = useCallback(
    async (requestId, payload) => {
      if (demo) {
        setDemoMaintenanceRequests((prev) =>
          prev.map((r) =>
            r.request_id === requestId
              ? {
                  ...r,
                  status: payload.status,
                  staff_remarks: payload.staff_remarks || r.staff_remarks,
                  history: [
                    ...(r.history || []),
                    { at: new Date().toISOString(), by: user.full_name, role: user.role, action: payload.status, note: payload.staff_remarks || "" },
                  ],
                }
              : r
          )
        );
        toast(`Maintenance request marked ${payload.status} (demo).`);
        return;
      }
      await request(`/api/maintenance-requests/${requestId}`, {
        method: "PATCH",
        body: payload,
      });
      await Promise.all([loadMaintenanceRequests(), loadNotifications()]);
      toast(`Maintenance request marked ${payload.status}.`);
    },
    [demo, user, loadMaintenanceRequests, loadNotifications, toast]
  );

  const ask = useCallback((config) => setDialog(config), []);

  const peopleList = directoryUsers.length > 0 ? directoryUsers : faculty;

  return {
    user,
    role,
    demo,
    api,
    venues,
    departments,
    faculty,
    hods,
    maintenanceStaff,
    peopleList,
    meetings,
    events,
    tasks,
    maintenanceRequests,
    userDepartment,
    notices,
    unread,
    preferences,
    smtpConfigured,
    notificationRules,
    emailLogs,
    markNotificationRead,
    markAllNotificationsRead,
    savePreferences,
    saveNotificationRule,
    runReminderSweep,
    nav,
    setNav,
    search,
    setSearch,
    modal,
    setModal,
    dialog,
    setDialog,
    ask,
    toastMsg,
    setToastMsg,
    toast,
    dark,
    setDark,
    signIn,
    signUp,
    enterDemo,
    signOut,
    reload: loadAll,
    createEvent,
    decideEvent,
    rescheduleEvent,
    requestExtension,
    withdrawEvent,
    toggleTask,
    assignSetupTask,
    createMeeting,
    respondMeeting,
    updateMeeting,
    updateUserRole,
    provisionUser,
    updateUser,
    createMaintenanceRequest,
    updateMaintenanceRequest,
  };
}
