// Import the Firebase services used by this application.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, getDocs, doc, setDoc, getDoc,
  query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// STEP 1: Replace these example values with your Firebase project's web-app config.
const firebaseConfig = {
  apiKey: "AIzaSyBIoE-4ophf026FDK5sd8mx3T5XiBfE8u4",
  authDomain: "itu-lms-39626.firebaseapp.com",
  projectId: "itu-lms-39626",
  storageBucket: "itu-lms-39626.firebasestorage.app",
  messagingSenderId: "7253609295",
  appId: "1:7253609295:web:b3518846189e771d92d33a",
  measurementId: "G-0NYXTR36EJ"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

let currentUser = null;
let courses = [];
let assignments = [];
let completedIds = new Set();
let authMode = "login";

const $ = (id) => document.getElementById(id);
const authSection = $("auth-section");
const appSection = $("app-section");

function showMessage(id, message, success = false) {
  const element = $(id);
  element.textContent = message;
  element.classList.toggle("success", success);
}
function safeDate(value) {
  if (!value) return "No deadline";
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  })[char]);
}
function setAuthMode(mode) {
  authMode = mode;
  $("login-tab").classList.toggle("active", mode === "login");
  $("register-tab").classList.toggle("active", mode === "register");
  $("auth-title").textContent = mode === "login" ? "Welcome back" : "Create your account";
  $("auth-description").textContent = mode === "login"
    ? "Log in to continue to your dashboard."
    : "Register with your email address to get started.";
  $("auth-submit").textContent = mode === "login" ? "Log in" : "Create account";
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  showMessage("auth-message", "");
}
$("login-tab").addEventListener("click", () => setAuthMode("login"));
$("register-tab").addEventListener("click", () => setAuthMode("register"));

$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  $("auth-submit").disabled = true;
  showMessage("auth-message", "Please wait...");
  try {
    if (authMode === "register") {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      await setDoc(doc(db, "users", result.user.uid), {
        email, createdAt: serverTimestamp()
      });
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    showMessage("auth-message", friendlyError(error));
  } finally {
    $("auth-submit").disabled = false;
  }
});
function friendlyError(error) {
  const messages = {
    "auth/email-already-in-use": "This email already has an account. Try logging in.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Your password must contain at least 6 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/network-request-failed": "Network error. Check your internet connection."
  };
  return messages[error.code] || error.message || "Something went wrong.";
}

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    $("account-area").classList.remove("hidden");
    $("user-email").textContent = user.email || "";
    await loadAllData();
    showPage("dashboard");
  } else {
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    $("account-area").classList.add("hidden");
  }
});
$("logout-btn").addEventListener("click", async () => {
  try { await signOut(auth); }
  catch (error) { alert(friendlyError(error)); }
});

async function loadAllData() {
  if (!currentUser) return;
  try {
    const courseQuery = query(collection(db, "courses"), orderBy("createdAt", "desc"));
    const assignmentQuery = query(collection(db, "assignments"), orderBy("createdAt", "desc"));
    const [courseSnapshot, assignmentSnapshot] = await Promise.all([
      getDocs(courseQuery), getDocs(assignmentQuery)
    ]);
    courses = courseSnapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    assignments = assignmentSnapshot.docs.map(item => ({ id: item.id, ...item.data() }));

    completedIds = new Set();
    const completionReads = assignments.map(async (assignment) => {
      const completionRef = doc(db, "assignments", assignment.id, "completions", currentUser.uid);
      const completion = await getDoc(completionRef);
      if (completion.exists() && completion.data().completed === true) completedIds.add(assignment.id);
    });
    await Promise.all(completionReads);
    renderAll();
  } catch (error) {
    console.error(error);
    alert("Could not load LMS data. Check your Firebase configuration and Firestore rules.\n" + friendlyError(error));
  }
}

function showPage(page) {
  document.querySelectorAll(".page").forEach(section => section.classList.add("hidden"));
  const target = $(page + "-page");
  if (target) target.classList.remove("hidden");
  document.querySelectorAll(".nav-link").forEach(button =>
    button.classList.toggle("active", button.dataset.page === page));
}
document.querySelectorAll(".nav-link").forEach(button =>
  button.addEventListener("click", () => showPage(button.dataset.page)));
document.querySelectorAll("[data-go]").forEach(button =>
  button.addEventListener("click", () => showPage(button.dataset.go)));

function renderAll() {
  $("course-count").textContent = courses.length;
  $("assignment-count").textContent = assignments.length;
  $("completed-count").textContent = completedIds.size;
  renderCourses();
  renderAssignments();
  renderCourseSelect();
  renderDashboard();
}
function courseCard(course) {
  return `<article class="course-card" data-course-id="${escapeHTML(course.id)}">
    <span class="course-code">${escapeHTML(course.code || "")}</span>
    <h3>${escapeHTML(course.name || "")}</h3>
    <p>${escapeHTML(course.description || "")}</p>
    <div class="course-meta">Instructor: ${escapeHTML(course.instructor || "Not specified")}</div>
  </article>`;
}
function attachCourseClicks(container) {
  container.querySelectorAll("[data-course-id]").forEach(card => {
    card.addEventListener("click", () => openCourse(card.dataset.courseId));
  });
}
function renderCourses() {
  const html = courses.length ? courses.map(courseCard).join("") :
    '<div class="empty-state">No courses have been added yet. Use the form above to add your first course.</div>';
  $("courses-list").innerHTML = html;
  attachCourseClicks($("courses-list"));
}
function assignmentCard(assignment) {
  const course = courses.find(item => item.id === assignment.courseId);
  const completed = completedIds.has(assignment.id);
  return `<article class="assignment-card">
    <div><h3>${escapeHTML(assignment.title || "")}</h3>
      <p>${escapeHTML(course ? course.name : "Course unavailable")} · ${escapeHTML(assignment.description || "")}</p>
    </div>
    <div class="assignment-side">
      <div class="deadline">Due: ${escapeHTML(safeDate(assignment.deadline))}</div>
      ${completed
        ? '<span class="complete-label">✓ Completed</span>'
        : `<button class="button button-outline small-button" data-complete-id="${escapeHTML(assignment.id)}">Mark completed</button>`}
    </div>
  </article>`;
}
function attachCompletionButtons(container) {
  container.querySelectorAll("[data-complete-id]").forEach(button => {
    button.addEventListener("click", () => markCompleted(button.dataset.completeId));
  });
}
function renderAssignments() {
  const html = assignments.length ? assignments.map(assignmentCard).join("") :
    '<div class="empty-state">No assignments yet. Create one using the form above.</div>';
  $("assignments-list").innerHTML = html;
  attachCompletionButtons($("assignments-list"));
}
function renderCourseSelect() {
  $("assignment-course").innerHTML = '<option value="">Select a course</option>' +
    courses.map(course => `<option value="${escapeHTML(course.id)}">${escapeHTML(course.code)} — ${escapeHTML(course.name)}</option>`).join("");
}
function renderDashboard() {
  const upcoming = [...assignments].sort((a,b) => (a.deadline || "").localeCompare(b.deadline || "")).slice(0,4);
  $("dashboard-assignments").innerHTML = upcoming.length
    ? upcoming.map(assignmentCard).join("")
    : '<div class="empty-state">No assignments to display yet.</div>';
  attachCompletionButtons($("dashboard-assignments"));
  const recentCourses = courses.slice(0,4);
  $("dashboard-courses").innerHTML = recentCourses.length
    ? recentCourses.map(courseCard).join("")
    : '<div class="empty-state">Your courses will appear here.</div>';
  attachCourseClicks($("dashboard-courses"));
}

$("course-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return;
  const button = event.submitter;
  button.disabled = true;
  try {
    await addDoc(collection(db, "courses"), {
      name: $("course-name").value.trim(),
      code: $("course-code").value.trim().toUpperCase(),
      instructor: $("course-instructor").value.trim(),
      description: $("course-description").value.trim(),
      ownerUid: currentUser.uid,
      createdAt: serverTimestamp()
    });
    event.target.reset();
    showMessage("course-message", "Course added successfully.", true);
    await loadAllData();
  } catch (error) {
    showMessage("course-message", friendlyError(error));
  } finally { button.disabled = false; }
});

$("assignment-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return;
  const button = event.submitter;
  button.disabled = true;
  try {
    await addDoc(collection(db, "assignments"), {
      title: $("assignment-title").value.trim(),
      courseId: $("assignment-course").value,
      description: $("assignment-description").value.trim(),
      deadline: $("assignment-deadline").value,
      ownerUid: currentUser.uid,
      createdAt: serverTimestamp()
    });
    event.target.reset();
    showMessage("assignment-message", "Assignment created successfully.", true);
    await loadAllData();
  } catch (error) {
    showMessage("assignment-message", friendlyError(error));
  } finally { button.disabled = false; }
});

async function markCompleted(assignmentId) {
  if (!currentUser) return;
  try {
    await setDoc(doc(db, "assignments", assignmentId, "completions", currentUser.uid), {
      completed: true,
      userUid: currentUser.uid,
      updatedAt: serverTimestamp()
    });
    completedIds.add(assignmentId);
    renderAll();
  } catch (error) {
    alert("Could not update completion status: " + friendlyError(error));
  }
}

function openCourse(courseId) {
  const course = courses.find(item => item.id === courseId);
  if (!course) return;
  const courseAssignments = assignments.filter(item => item.courseId === courseId);
  $("course-detail").innerHTML = `
    <div class="detail-hero">
      <span class="course-code">${escapeHTML(course.code || "")}</span>
      <h1>${escapeHTML(course.name || "")}</h1>
      <p>Instructor: ${escapeHTML(course.instructor || "Not specified")}</p>
      <p>${escapeHTML(course.description || "")}</p>
    </div>
    <div class="section-heading"><div><h2>Course assignments</h2><p class="muted">Assignments associated with this course.</p></div></div>
    <div id="course-assignment-list" class="item-list">
      ${courseAssignments.length ? courseAssignments.map(assignmentCard).join("") :
        '<div class="empty-state">There are no assignments for this course yet.</div>'}
    </div>`;
  attachCompletionButtons($("course-assignment-list"));
  showPage("course-detail");
}
$("back-courses").addEventListener("click", () => showPage("courses"));
