export const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5000";

async function req(path, { method = "GET", body, token, keepalive = false } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000); // 60 s - Render free tier can take 30–50 s to cold-start

  try {
    const res = await fetch(API_BASE + path, {
      method,
      cache: "no-store",
      signal: controller.signal,
      keepalive,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    clearTimeout(timeout);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errorMsg = data.error || (res.status === 429 ? "Too many requests. Please wait a moment and try again." : "Something went wrong");
      const err = new Error(errorMsg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } catch (e) {
    clearTimeout(timeout);
    if (e.name === "AbortError") throw new Error("Request timed out - server may be waking up, please try again");
    throw e;
  }
}

export const apiSignup    = (b) => req("/api/auth/signup", { method: "POST", body: b });
export const apiLogin     = (b) => req("/api/auth/login",  { method: "POST", body: b });
export const apiMe        = (token) => req("/api/auth/me", { token });
// Swap a still-valid token for a fresh one, so a short session TTL never
// interrupts an active user. A revoked token can't renew - requireAuth kills it.
export const apiRefresh   = (token) => req("/api/auth/refresh", { method: "POST", token });
// Ends every session for the account (lost phone, shared computer) and returns a
// fresh token so the device that asked stays signed in.
export const apiLogoutAll = (token) => req("/api/auth/logout-all", { method: "POST", token });
export const apiUpdateProfile = (token, b) => req("/api/auth/profile", { method: "PATCH", body: b, token });
export const apiForgot          = (b) => req("/api/auth/forgot", { method: "POST", body: b });
export const apiVerifyResetOtp  = (b) => req("/api/auth/verify-reset-otp", { method: "POST", body: b });
export const apiReset           = (b) => req("/api/auth/reset",  { method: "POST", body: b });
export const apiSendOtp   = (b) => req("/api/otp/send",    { method: "POST", body: b });
export const apiVerifyOtp = (b) => req("/api/otp/verify",  { method: "POST", body: b });
export const apiMyEnrollments = (token) => req("/api/payment/my-enrollments", { token });
export const apiSendParentReport = (token, b) => req("/api/mentorship/parent-report", { method: "POST", body: b, token });
// Mentor-assigned weekly tasks - student fetches the ones set for their batch.
export const apiMyMentorTasks = (token, studentId, plan) => {
  const qs = new URLSearchParams();
  if (studentId) qs.set("studentId", studentId);
  if (plan) qs.set("plan", plan);
  const suffix = qs.toString();
  return req(`/api/mentorship/my-tasks${suffix ? `?${suffix}` : ""}`, { token });
};
// The mentor assigned to this student ID - name + college, for the tracking header.
export const apiMyMentor = (token, studentId, plan) => {
  const qs = new URLSearchParams();
  if (studentId) qs.set("studentId", studentId);
  if (plan) qs.set("plan", plan);
  const suffix = qs.toString();
  return req(`/api/mentorship/my-mentor${suffix ? `?${suffix}` : ""}`, { token });
};
// Cross-device dashboard sync - load/save the study-data blob per account + plan.
export const apiGetProgress = (token, plan) =>
  req(`/api/mentorship/progress${plan ? `?plan=${encodeURIComponent(plan)}` : ""}`, { token });
export const apiSaveProgress = (token, plan, data, opts = {}) =>
  req(`/api/mentorship/progress${plan ? `?plan=${encodeURIComponent(plan)}` : ""}`, {
    method: "PUT",
    body: { data },
    token,
    keepalive: Boolean(opts.keepalive),
  });

// ── Community (per-batch doubt forum) ───────────────────────────────────────
// `plan` scopes the call to ONE of the student's batches (they may belong to
// several). It's optional - the server falls back to the most recent batch -
// and is always re-verified server-side against what the user actually owns.
const batchQ = (plan, extra = "") => {
  const parts = [];
  if (plan) parts.push(`plan=${encodeURIComponent(plan)}`);
  if (extra) parts.push(extra);
  return parts.length ? `?${parts.join("&")}` : "";
};

export const apiCommunityMe        = (token, plan) => req(`/api/community/me${batchQ(plan)}`, { token });
export const apiCommunityMembers   = (token, plan) => req(`/api/community/members${batchQ(plan)}`, { token });
export const apiCommunityFeed      = (token, tab = "all", plan, subject) =>
  req(`/api/community/feed${batchQ(plan, `tab=${tab}${subject ? `&subject=${encodeURIComponent(subject)}` : ""}`)}`, { token });
export const apiCommunityCreatePost = (token, b, plan) => req(`/api/community/posts${batchQ(plan)}`, { method: "POST", body: b, token });
export const apiCommunityDeletePost = (token, id, plan) => req(`/api/community/posts/${id}${batchQ(plan)}`, { method: "DELETE", token });
export const apiCommunityLikePost  = (token, id, plan) => req(`/api/community/posts/${id}/like${batchQ(plan)}`, { method: "POST", token });
export const apiCommunityReplies   = (token, id, plan) => req(`/api/community/posts/${id}/replies${batchQ(plan)}`, { token });
export const apiCommunityReply     = (token, id, b, plan) => req(`/api/community/posts/${id}/replies${batchQ(plan)}`, { method: "POST", body: b, token });
export const apiCommunityLikeReply = (token, id, plan) => req(`/api/community/replies/${id}/like${batchQ(plan)}`, { method: "POST", token });
export const apiCommunitySignUpload = (token, plan) => req(`/api/community/sign-upload${batchQ(plan)}`, { method: "POST", body: {}, token });

// ── Public community (open to free, enrolled & not-enrolled users) ──────────
export const apiPublicMe          = (token) => req("/api/public-community/me", { token });
export const apiPublicFeed        = (token, tab = "all", subject, category) =>
  req(`/api/public-community/feed?tab=${tab}${subject ? `&subject=${encodeURIComponent(subject)}` : ""}${category ? `&category=${encodeURIComponent(category)}` : ""}`, { token });
export const apiPublicCreatePost  = (token, b) => req("/api/public-community/posts", { method: "POST", body: b, token });
export const apiPublicDeletePost  = (token, id) => req(`/api/public-community/posts/${id}`, { method: "DELETE", token });
export const apiPublicLikePost    = (token, id) => req(`/api/public-community/posts/${id}/like`, { method: "POST", token });
export const apiPublicReplies     = (token, id) => req(`/api/public-community/posts/${id}/replies`, { token });
export const apiPublicReply       = (token, id, b) => req(`/api/public-community/posts/${id}/replies`, { method: "POST", body: b, token });
export const apiPublicLikeReply   = (token, id) => req(`/api/public-community/replies/${id}/like`, { method: "POST", token });
export const apiPublicSignUpload  = (token) => req("/api/public-community/sign-upload", { method: "POST", body: {}, token });

// Admin endpoints use the x-admin-token header (passed via `adminToken`).
function adminReq(path, adminToken, { method = "GET", body } = {}) {
  return fetch(API_BASE + path, {
    method,
    headers: { "Content-Type": "application/json", "x-admin-token": adminToken },
    cache: "no-store",
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (res) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || `Server error ${res.status}`); e.status = res.status; throw e; }
    return data;
  });
}

// ── Mentor dashboard ────────────────────────────────────────────────────────
// Mentors authenticate with their own credentials and carry a mentor-typed
// token - the server refuses it on any student route, so it is kept in its own
// storage key rather than reusing the student session.
export const apiMentorLogin    = (b) => req("/api/mentor/login", { method: "POST", body: b });
export const apiMentorMe       = (token) => req("/api/mentor/me", { token });
export const apiMentorSetPassword = (token, b) => req("/api/mentor/password", { method: "POST", body: b, token });
export const apiMentorStudents = (token) => req("/api/mentor/students", { token });
const mentorScoped = (sid, path) => `/api/mentor/students/${encodeURIComponent(sid)}/${path}`;
export const apiMentorStudentProgress = (token, sid) => req(mentorScoped(sid, "progress"), { token });
export const apiMentorStudentTests    = (token, sid) => req(mentorScoped(sid, "tests"), { token });
export const apiMentorStudentTasks    = (token, sid) => req(mentorScoped(sid, "tasks"), { token });
// Assign / replace the student's mandatory task list - the one write a mentor has.
export const apiMentorSetStudentTasks = (token, sid, tasks) =>
  req(mentorScoped(sid, "tasks"), { method: "PUT", body: { tasks }, token });

export const apiMentorStudentLogins = (token, range = "7d") =>
  req(`/api/mentor/student-logins?range=${encodeURIComponent(range)}`, { token });

export const apiMentorStudentsOverview = (token) =>
  req("/api/mentor/students-overview", { token });

export const apiMentorSendEmail = (token, b) =>
  req("/api/mentor/send-email", { method: "POST", body: b, token });

// ── Admin → mentor management ───────────────────────────────────────────────
export const apiAdminMentorList   = (adminToken) => adminReq("/api/admin/mentors", adminToken);
export const apiAdminMentorCreate = (adminToken, b) => adminReq("/api/admin/mentors", adminToken, { method: "POST", body: b });
export const apiAdminMentorUpdate = (adminToken, id, b) => adminReq(`/api/admin/mentors/${id}`, adminToken, { method: "PATCH", body: b });
export const apiAdminMentorAssign = (adminToken, id, studentId) =>
  adminReq(`/api/admin/mentors/${id}/students`, adminToken, { method: "POST", body: { studentId } });
export const apiAdminMentorUnassign = (adminToken, id, studentId) =>
  adminReq(`/api/admin/mentors/${id}/students/${encodeURIComponent(studentId)}`, adminToken, { method: "DELETE" });
export const apiAdminMentorDelete = (adminToken, id) =>
  adminReq(`/api/admin/mentors/${id}`, adminToken, { method: "DELETE" });
export const apiAdminMentorResetPassword = (adminToken, id) =>
  adminReq(`/api/admin/mentors/${id}/reset-password`, adminToken, { method: "POST" });
export const apiAdminEligibleStudents = (adminToken) =>
  adminReq("/api/admin/mentors/eligible-students", adminToken);
export const apiAdminSetStudentGroup = (adminToken, studentId, studentGroup) =>
  adminReq("/api/admin/mentors/student-group", adminToken, { method: "POST", body: { studentId, studentGroup } });
export const apiAdminAllStudentsOverview = (adminToken) =>
  adminReq("/api/admin/mentors/all-students-overview", adminToken);
export const apiAdminAnalyticsOverview = (adminToken, range = "30d", startDate, endDate) => {
  const p = new URLSearchParams();
  if (range) p.append("range", range);
  if (startDate) p.append("startDate", startDate);
  if (endDate) p.append("endDate", endDate);
  return adminReq(`/api/admin/analytics/overview?${p.toString()}`, adminToken);
};
export const apiAdminMentorTracking = (adminToken, range = "30d", startDate, endDate, mentorId) => {
  const p = new URLSearchParams();
  if (range) p.append("range", range);
  if (startDate) p.append("startDate", startDate);
  if (endDate) p.append("endDate", endDate);
  if (mentorId) p.append("mentorId", mentorId);
  return adminReq(`/api/admin/mentors/tracking-analytics?${p.toString()}`, adminToken);
};
export const apiAdminMentorTrackingDetail = (adminToken, mentorId, range = "30d", startDate, endDate) => {
  const p = new URLSearchParams();
  if (range) p.append("range", range);
  if (startDate) p.append("startDate", startDate);
  if (endDate) p.append("endDate", endDate);
  return adminReq(`/api/admin/mentors/${mentorId}/tracking-detail?${p.toString()}`, adminToken);
};
export const apiAdminSendMentorEmail = (adminToken, body) =>
  adminReq("/api/admin/mentors/send-email", adminToken, { method: "POST", body });

// ── College reviews (hostel & mess) - reading is public, writing needs auth ──
export const apiReviewColleges   = () => req("/api/reviews/colleges");
export const apiReviewsForCollege = (college) => req(`/api/reviews?college=${encodeURIComponent(college)}`);
export const apiCreateReview     = (token, b) => req("/api/reviews", { method: "POST", body: b, token });

// ── CBT Student Portal & NTA Examination Engine ──────────────────────────────
export const apiCbtTests = (token, plan, category = "") =>
  req(`/api/cbt/tests${batchQ(plan, category ? `category=${encodeURIComponent(category)}` : "")}`, { token });
export const apiCbtUploadPhoto = (token, plan, body) =>
  req(`/api/cbt/profile/photo${batchQ(plan)}`, { method: "POST", body, token });
export const apiCbtInstructions = (token, testId, plan) =>
  req(`/api/cbt/tests/${testId}/instructions${batchQ(plan)}`, { token });
export const apiCbtStartTest = (token, testId, plan, accessCode = "") =>
  req(`/api/cbt/tests/${testId}/start${batchQ(plan)}`, {
    method: "POST",
    body: { access_code: accessCode },
    token,
  });
export const apiCbtSyncAttempt = (token, attemptId, plan, sinceRevision = 0, refresh = false) =>
  req(
    `/api/cbt/attempts/${attemptId}/sync${batchQ(
      plan,
      `since_revision=${Number(sinceRevision || 0)}${refresh ? "&refresh=1" : ""}`
    )}`,
    { token }
  );
export const apiCbtAutosaveAnswer = (token, attemptId, plan, body) =>
  req(`/api/cbt/attempts/${attemptId}/answer${batchQ(plan)}`, { method: "PUT", body, token });
export const apiCbtProctorAttempt = (token, attemptId, plan, body) =>
  req(`/api/cbt/attempts/${attemptId}/proctor${batchQ(plan)}`, { method: "POST", body, token });
export const apiCbtSubmitAttempt = (token, attemptId, plan, body) =>
  req(`/api/cbt/attempts/${attemptId}/submit${batchQ(plan)}`, { method: "POST", body, token });
export const apiCbtAttempts = (token, plan) =>
  req(`/api/cbt/attempts${batchQ(plan)}`, { token });
export const apiCbtAttemptAnalysis = (token, attemptId, plan) =>
  req(`/api/cbt/attempts/${attemptId}/analysis${batchQ(plan)}`, { token });
export const apiCbtSaveReflection = (token, attemptId, plan, body) =>
  req(`/api/cbt/attempts/${attemptId}/reflection${batchQ(plan)}`, { method: "PATCH", body, token });
export const apiCbtAnnotateAnswer = (token, attemptId, questionId, plan, body) =>
  req(`/api/cbt/attempts/${attemptId}/answers/${questionId}/annotate${batchQ(plan)}`, {
    method: "PATCH",
    body,
    token,
  });
export const apiCbtAnalyticsOverview = (token, plan) =>
  req(`/api/cbt/analytics/overview${batchQ(plan)}`, { token });
export const apiCbtMistakeNotebook = (token, plan, filters = {}) => {
  const qs = Object.entries(filters)
    .filter(([, v]) => v !== "" && v != null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return req(`/api/cbt/mistake-notebook${batchQ(plan, qs)}`, { token });
};
export const apiCbtUpdateMistake = (token, entryId, plan, body) =>
  req(`/api/cbt/mistake-notebook/${entryId}${batchQ(plan)}`, { method: "PATCH", body, token });
export const apiCbtRetryMistake = (token, entryId, plan, answerPayload) =>
  req(`/api/cbt/mistake-notebook/${entryId}/retry${batchQ(plan)}`, {
    method: "POST",
    body: { answer_payload: answerPayload },
    token,
  });
export const apiCbtReportIssue = (token, plan, body) =>
  req(`/api/cbt/reports${batchQ(plan)}`, { method: "POST", body, token });
export const apiCbtRequestReattempt = (token, testId, plan, body = {}) =>
  req(`/api/cbt/tests/${testId}/reattempt-request${batchQ(plan)}`, { method: "POST", body, token });

// ── CBT Admin Panel APIs ─────────────────────────────────────────────────────
export const apiCbtAdminTaxonomy = (adminToken) =>
  adminReq("/api/cbt/admin/taxonomy", adminToken);
export const apiCbtAdminCreateChapter = (adminToken, body) =>
  adminReq("/api/cbt/admin/chapters", adminToken, { method: "POST", body });
export const apiCbtAdminCreateTopic = (adminToken, body) =>
  adminReq("/api/cbt/admin/topics", adminToken, { method: "POST", body });
export const apiCbtAdminUploadAsset = (adminToken, body) =>
  adminReq("/api/cbt/admin/assets/upload", adminToken, { method: "POST", body });
export const apiCbtAdminQuestions = (adminToken, filters = {}) => {
  const qs = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v !== "" && v != null)
  ).toString();
  return adminReq(`/api/cbt/admin/questions${qs ? `?${qs}` : ""}`, adminToken);
};
export const apiCbtAdminPickByNumbers = (adminToken, body) =>
  adminReq("/api/cbt/admin/questions/by-numbers", adminToken, { method: "POST", body });
export const apiCbtAdminCreateQuestion = (adminToken, body) =>
  adminReq("/api/cbt/admin/questions", adminToken, { method: "POST", body });
export const apiCbtAdminUpdateQuestion = (adminToken, id, body) =>
  adminReq(`/api/cbt/admin/questions/${id}`, adminToken, { method: "PATCH", body });
export const apiCbtAdminDeleteQuestion = (adminToken, id) =>
  adminReq(`/api/cbt/admin/questions/${id}`, adminToken, { method: "DELETE" });

export const apiCbtAdminTests = (adminToken) =>
  adminReq("/api/cbt/admin/tests", adminToken);
export const apiCbtAdminTestAttempts = (adminToken, id) =>
  adminReq(`/api/cbt/admin/tests/${id}/attempts`, adminToken);
export const apiCbtAdminTestDetail = (adminToken, id) =>
  adminReq(`/api/cbt/admin/tests/${id}`, adminToken);
export const apiCbtAdminCreateTest = (adminToken, body) =>
  adminReq("/api/cbt/admin/tests", adminToken, { method: "POST", body });
export const apiCbtAdminUpdateTest = (adminToken, id, body) =>
  adminReq(`/api/cbt/admin/tests/${id}`, adminToken, { method: "PATCH", body });
export const apiCbtAdminDeleteTest = (adminToken, id) =>
  adminReq(`/api/cbt/admin/tests/${id}`, adminToken, { method: "DELETE" });
export const apiCbtAdminAssembleTest = (adminToken, id, body) =>
  adminReq(`/api/cbt/admin/tests/${id}/questions`, adminToken, { method: "PUT", body });
export const apiCbtAdminAssignStudents = (adminToken, id, body) =>
  adminReq(`/api/cbt/admin/tests/${id}/assign-students`, adminToken, { method: "POST", body });
export const apiCbtAdminRegradeTest = (adminToken, id) =>
  adminReq(`/api/cbt/admin/tests/${id}/regrade`, adminToken, { method: "POST", body: {} });

export const apiCbtAdminMentors = (adminToken) =>
  adminReq("/api/cbt/admin/mentors", adminToken);
export const apiCbtAdminApproveMentor = (adminToken, mentorId, approved) =>
  adminReq(`/api/cbt/admin/mentors/${mentorId}/approval`, adminToken, {
    method: "PATCH",
    body: { approved },
  });

export const apiCbtAdminCodes = (adminToken, testId = "") =>
  adminReq(`/api/cbt/admin/codes${testId ? `?test_id=${encodeURIComponent(testId)}` : ""}`, adminToken);
export const apiCbtAdminCreateCode = (adminToken, testId, body) =>
  adminReq(`/api/cbt/admin/tests/${testId}/codes`, adminToken, { method: "POST", body });
export const apiCbtAdminUpdateCode = (adminToken, codeId, body) =>
  adminReq(`/api/cbt/admin/codes/${codeId}`, adminToken, { method: "PATCH", body });

export const apiCbtAdminReports = (adminToken, status = "open") =>
  adminReq(`/api/cbt/admin/reports?status=${encodeURIComponent(status)}`, adminToken);
export const apiCbtAdminResolveReport = (adminToken, reportId, body) =>
  adminReq(`/api/cbt/admin/reports/${reportId}`, adminToken, { method: "PATCH", body });

export const apiCbtAdminReattemptRequests = (adminToken, status = "all") =>
  adminReq(`/api/cbt/admin/reattempt-requests?status=${encodeURIComponent(status)}`, adminToken);
export const apiCbtAdminResolveReattemptRequest = (adminToken, requestId, body) =>
  adminReq(`/api/cbt/admin/reattempt-requests/${requestId}`, adminToken, { method: "PATCH", body });

// ── CBT Mentor Portal APIs ───────────────────────────────────────────────────
export const apiCbtMentorStatus = (token) => req("/api/cbt/mentor/status", { token });
export const apiCbtMentorTests = (token) => req("/api/cbt/mentor/tests", { token });
export const apiCbtMentorTestPaper = (token, testId, embed = false) =>
  req(`/api/cbt/mentor/tests/${encodeURIComponent(testId)}/paper${embed ? "?embed=1" : ""}`, { token });
export const apiCbtMentorCodes = (token) => req("/api/cbt/mentor/codes", { token });
export const apiCbtMentorUploadTestWithCode = (token, body) =>
  req("/api/cbt/mentor/codes/upload-test", { method: "POST", body, token });
export const apiCbtMentorCreateCode = (token, testId, body) =>
  req(`/api/cbt/mentor/tests/${testId}/codes`, { method: "POST", body, token });
export const apiCbtMentorStudentOverview = (token, studentId) =>
  req(`/api/cbt/mentor/students/${encodeURIComponent(studentId)}/overview`, { token });
export const apiCbtMentorAttemptDetail = (token, studentId, attemptId) =>
  req(`/api/cbt/mentor/students/${encodeURIComponent(studentId)}/attempts/${attemptId}`, { token });
export const apiCbtMentorAssignTest = (token, studentId, body) =>
  req(`/api/cbt/mentor/students/${encodeURIComponent(studentId)}/assign`, { method: "POST", body, token });
export const apiCbtMentorReviewAttempt = (token, studentId, attemptId, body) =>
  req(`/api/cbt/mentor/students/${encodeURIComponent(studentId)}/attempts/${attemptId}/review`, {
    method: "PATCH",
    body,
    token,
  });