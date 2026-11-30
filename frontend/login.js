// ================== LOGIN ==================
// USE_BACKEND_LOGIN = true  -> checks the email/password with the backend's POST /api/login
// USE_BACKEND_LOGIN = false -> old demo mode: any email and a 4+ character password work
const USE_BACKEND_LOGIN = true;
// Where the backend runs: set in config.js (falls back to your laptop)
const BACKEND = (typeof BACKEND_URL !== "undefined" ? BACKEND_URL : "http://localhost:8000").replace(/\/+$/, "");
const LOGIN_URL = BACKEND + "/api/login";
const ACTIVATE_URL = BACKEND + "/api/activate";

// The "Try demo account" button logs in with this account (it exists in the backend's USERS)
const DEMO_EMAIL = "demo@wasteless.org";
const DEMO_PASSWORD = "demo1234";

// Already logged in? Skip the login page.
if (localStorage.getItem("wasteless_user") || sessionStorage.getItem("wasteless_user")) {
  window.location.href = "index.html";
}

const form = document.querySelector("#login-form");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");


// ---------- 1. Show / hide password ----------
// Eye icons from Heroicons (20 solid, MIT licence)
const EYE_OPEN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path fill-rule="evenodd" d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" clip-rule="evenodd"/></svg>`;
const EYE_CLOSED = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M3.28 2.22a.75.75 0 0 0-1.06 1.06l14.5 14.5a.75.75 0 1 0 1.06-1.06l-1.745-1.745a10.029 10.029 0 0 0 3.3-4.38 1.651 1.651 0 0 0 0-1.185A10.004 10.004 0 0 0 9.999 3a9.956 9.956 0 0 0-4.744 1.194L3.28 2.22ZM7.752 6.69l1.092 1.092a2.5 2.5 0 0 1 3.374 3.373l1.091 1.092a4 4 0 0 0-5.557-5.557Z" clip-rule="evenodd"/><path d="m10.748 13.93 2.523 2.523a9.987 9.987 0 0 1-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 0 1 0-1.186A10.007 10.007 0 0 1 2.839 6.02L6.07 9.252a4 4 0 0 0 4.678 4.678Z"/></svg>`;

document.querySelector("#toggle-password").addEventListener("click", event => {
  const isHidden = passwordInput.type === "password";
  passwordInput.type = isHidden ? "text" : "password";
  const button = event.currentTarget;
  button.innerHTML = isHidden ? EYE_CLOSED : EYE_OPEN;
  button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
});


// ---------- 2. Error messages ----------
function showError(input, message) {
  const field = input.closest(".field");      // the <div class="field"> around the input
  field.classList.add("invalid");
  field.querySelector(".error").textContent = message;
}

function clearError(input) {
  const field = input.closest(".field");
  field.classList.remove("invalid");
  field.querySelector(".error").textContent = "";
}

// Remove the error as soon as the user starts typing again
[emailInput, passwordInput].forEach(input => {
  input.addEventListener("input", () => clearError(input));
});


// ---------- 3. Check the form ----------
function validate() {
  let ok = true;
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (email === "") {
    showError(emailInput, "Please enter your email or staff ID.");
    ok = false;
  } else if (email.includes("@") && !/^\S+@\S+\.\S+$/.test(email)) {
    // It has an @, so it should look like an email: something@something.something
    showError(emailInput, "That email doesn't look right.");
    ok = false;
  }

  if (password === "") {
    showError(passwordInput, "Please enter your password.");
    ok = false;
  } else if (password.length < 4) {
    showError(passwordInput, "Password must be at least 4 characters.");
    ok = false;
  }

  return ok;
}


// ---------- 4. Turn an email into a display name ----------
// "amina.bello@clinic.org" -> "Amina Bello"
function nameFromEmail(email) {
  const beforeAt = email.split("@")[0];
  return beforeAt
    .split(/[._-]/)                                     // split on . _ or -
    .filter(part => part !== "")
    .map(part => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}


// ---------- 5. Save the user and open the dashboard ----------
function saveUser(user, remember) {
  const text = JSON.stringify(user);
  // Remember me = keep after the browser closes (localStorage)
  // Otherwise  = forget when the tab closes (sessionStorage)
  if (remember) {
    localStorage.setItem("wasteless_user", text);
  } else {
    sessionStorage.setItem("wasteless_user", text);
  }
  window.location.href = "index.html";
}

// Send JSON to the backend (log in or create account).
// Returns { token, user: { name, email, staff_id, clinic } } or throws an Error with a message to show.
async function postToBackend(url, body) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (networkError) {
    // fetch() only throws when it can't reach the server at all
    throw new Error("Can't reach the server. Check that the backend is running.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // FastAPI puts the error message in "detail" (a list when a field is invalid)
    let detail = data.detail;
    if (Array.isArray(detail)) detail = detail.map(d => d.msg).join("; ");
    throw new Error(typeof detail === "string" ? detail : `Something went wrong (error ${response.status}).`);
  }
  return data;
}

async function logIn(email, password, remember) {
  // Old demo mode: no backend, any email works
  if (!USE_BACKEND_LOGIN) {
    saveUser({ name: nameFromEmail(email), email, clinic: "Practice Hospital A" }, remember);
    return;
  }

  // Lock both buttons while we wait, so nobody double-clicks
  const buttons = document.querySelectorAll("#login-form button[type=submit], .demo-btn");
  const submit = document.querySelector("#login-form button[type=submit]");
  buttons.forEach(b => (b.disabled = true));
  submit.textContent = "Logging in…";

  try {
    const data = await postToBackend(LOGIN_URL, { email, password });
    // Keep the token with the user, so script.js can send it to the API
    saveUser({ ...data.user, token: data.token }, remember);
  } catch (error) {
    showError(passwordInput, error.message);
    buttons.forEach(b => (b.disabled = false));
    submit.textContent = "Log in";
  }
}

form.addEventListener("submit", event => {
  event.preventDefault(); // stop the page reloading
  if (!validate()) return;
  logIn(emailInput.value.trim(), passwordInput.value, document.querySelector("#remember").checked);
});


// ---------- 6. One-click demo accounts (for judges) ----------
// One button per practice hospital: each logs in as that hospital's demo nurse
document.querySelectorAll(".demo-btn").forEach(button => button.addEventListener("click", () => {
  logIn(button.dataset.email || DEMO_EMAIL, DEMO_PASSWORD, false);
}));


// ---------- 7. Activate your account (first sign-in) ----------
// Only staff a manager has pre-registered can do this: staff ID + one-time activation code.
const loginView = document.querySelector("#login-view");
const signupView = document.querySelector("#signup-view");
const signupForm = document.querySelector("#signup-form");
const su = {
  staff: document.querySelector("#su-staff"),
  code: document.querySelector("#su-code"),
  email: document.querySelector("#su-email"),
  password: document.querySelector("#su-password"),
  confirm: document.querySelector("#su-confirm")
};

// Switch between the two forms
document.querySelector("#show-signup").addEventListener("click", event => {
  event.preventDefault();
  loginView.classList.add("hidden");
  signupView.classList.remove("hidden");
  su.staff.focus();
});
document.querySelector("#show-login").addEventListener("click", event => {
  event.preventDefault();
  signupView.classList.add("hidden");
  loginView.classList.remove("hidden");
});

// Remove a field's error as soon as the user types in it again
Object.values(su).forEach(input => input.addEventListener("input", () => clearError(input)));

function validateSignup() {
  let ok = true;
  const fail = (input, message) => { showError(input, message); ok = false; };
  if (su.staff.value.trim().length < 2) fail(su.staff, "Enter the staff ID your manager gave you.");
  if (su.code.value.trim().length < 4) fail(su.code, "Enter your activation code.");
  if (!/^\S+@\S+\.\S+$/.test(su.email.value.trim())) fail(su.email, "Please enter a valid email.");
  if (su.password.value.length < 8) fail(su.password, "Password must be at least 8 characters.");
  if (su.confirm.value !== su.password.value) fail(su.confirm, "The passwords don't match.");
  return ok;
}

// Which field a backend error message belongs under
function fieldForError(message) {
  const m = message.toLowerCase();
  if (m.includes("activation code") || m.includes("staff id") || m.includes("already activated")) return su.code;
  if (m.includes("email")) return su.email;
  if (m.includes("password")) return su.password;
  return su.confirm;  // anything else: just above the button
}

signupForm.addEventListener("submit", async event => {
  event.preventDefault(); // stop the page reloading
  if (!validateSignup()) return;
  if (!USE_BACKEND_LOGIN) {
    showError(su.confirm, "Activating accounts needs the backend (USE_BACKEND_LOGIN = true).");
    return;
  }
  const button = document.querySelector("#signup-btn");
  button.disabled = true;
  button.textContent = "Activating…";
  try {
    const data = await postToBackend(ACTIVATE_URL, {
      staff_id: su.staff.value.trim(),
      activation_code: su.code.value.trim(),
      email: su.email.value.trim(),
      password: su.password.value
    });
    saveUser({ ...data.user, token: data.token }, false);   // logged straight in
  } catch (error) {
    showError(fieldForError(error.message), error.message);
    button.disabled = false;
    button.textContent = "Activate and log in";
  }
});
