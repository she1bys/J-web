import {
  PASSWORD_MIN, account, accountsEnabled, emailProblem, passwordProblem, usernameProblem,
} from "@joanagame/shared";
import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon, logoWord } from "./icons";
import { toast } from "./toast";

export type AuthView = "signin" | "signup" | "forgot" | "recover";

/** Where Supabase sends people back to after confirming their email or resetting a password. */
// (the site's root, the address Supabase is set to send people back to: see docs/SUPABASE.md)
const returnUrl = () => `${location.origin}${import.meta.env.BASE_URL}`;

function field(o: {
  label: string; name: string; type?: string; autocomplete?: string; placeholder?: string; hint?: string; maxLength?: number;
}): { wrap: HTMLElement; input: HTMLInputElement; setError: (msg: string | null) => void; setHint: (msg: string, good?: boolean) => void } {
  const id = `f-${o.name}-${Math.random().toString(36).slice(2, 7)}`;
  const input = h("input", {
    id, name: o.name, type: o.type ?? "text", autocomplete: o.autocomplete, placeholder: o.placeholder,
    maxlength: o.maxLength, required: true, spellcheck: "false", autocapitalize: "off",
  });
  const note = h("p", { class: "field-note", id: `${id}-note` }, o.hint ?? "");
  input.setAttribute("aria-describedby", note.id);
  let control: HTMLElement = input;
  if (o.type === "password") {
    const toggle = h("button", { type: "button", class: "icon-btn field-eye", "aria-label": "Show password" }, icon("eye", 18));
    toggle.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
      toggle.replaceChildren(icon(show ? "eyeOff" : "eye", 18));
    });
    control = h("div", { class: "field-pw" }, input, toggle);
  }
  const wrap = h("div", { class: "field" }, h("label", { for: id }, o.label), control, note);
  return {
    wrap,
    input,
    setError: msg => {
      wrap.classList.toggle("field-bad", !!msg);
      wrap.classList.remove("field-good");
      input.setAttribute("aria-invalid", msg ? "true" : "false");
      note.textContent = msg ?? o.hint ?? "";
    },
    setHint: (msg, good) => {
      wrap.classList.remove("field-bad");
      wrap.classList.toggle("field-good", !!good);
      note.textContent = msg;
    },
  };
}

function header(title: string, sub: string): HTMLElement {
  return h("div", { class: "auth-head" }, logoWord(34, false, true), h("h2", null, title), h("p", { class: "muted" }, sub));
}

/** Sign in, create an account, reset a forgotten password, or choose a new one. */
export function openAuth(view: AuthView = "signin"): void {
  const d = new Dialog("Account", "auth-dialog");
  const busy = (btn: HTMLButtonElement, on: boolean, label: string) => {
    btn.disabled = on;
    btn.textContent = on ? "Please wait…" : label;
  };
  const formError = h("p", { class: "form-error", role: "alert" });
  const showError = (msg: string) => (formError.textContent = msg);

  const tabs = (active: "signin" | "signup") =>
    h("div", { class: "tabs", role: "tablist" },
      h("button", { type: "button", role: "tab", class: "tab", "aria-selected": String(active === "signin"), onclick: () => show("signin") }, "Sign in"),
      h("button", { type: "button", role: "tab", class: "tab", "aria-selected": String(active === "signup"), onclick: () => show("signup") }, "Create account"),
    );

  const show = (v: AuthView): void => {
    formError.textContent = "";
    if (!accountsEnabled()) {
      d.set(
        header("Accounts", "Coming soon"),
        h("p", { class: "auth-text" }, "Accounts aren't switched on for this site yet. You can still play every game as a guest: your progress is saved on this device."),
        h("button", { class: "btn btn-primary btn-block", type: "button", onclick: () => d.close() }, "Play as a guest"),
      );
      return;
    }
    if (v === "signin") {
      const email = field({ label: "Email", name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
      const pw = field({ label: "Password", name: "password", type: "password", autocomplete: "current-password" });
      const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Sign in");
      const form = h("form", { class: "form", novalidate: true },
        email.wrap, pw.wrap,
        h("button", { type: "button", class: "link-btn forgot", onclick: () => show("forgot") }, "Forgot your password?"),
        formError, submit);
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const bad = emailProblem(email.input.value);
        email.setError(bad);
        pw.setError(pw.input.value ? null : "Enter your password");
        if (bad || !pw.input.value) return;
        busy(submit, true, "Sign in");
        try {
          await account.signIn(email.input.value, pw.input.value);
          d.close();
          const p = account.state.profile;
          toast(p ? `Welcome back, ${p.display_name || p.username}` : "Welcome back!", "good");
        } catch (err) {
          showError((err as Error).message);
        } finally {
          busy(submit, false, "Sign in");
        }
      });
      d.set(header("Welcome back", "Sign in to play with your account"), tabs("signin"), form);
      setTimeout(() => email.input.focus(), 50);
    } else if (v === "signup") {
      const username = field({ label: "Username", name: "username", autocomplete: "username", placeholder: "ana_22", maxLength: 20, hint: "3 to 20 letters, numbers or _. Other players see this, and it can't be changed." });
      const display = field({ label: "Display name (optional)", name: "display", autocomplete: "nickname", placeholder: "Ana", maxLength: 24, hint: "Shown in games. You can change it any time." });
      display.input.required = false;
      const email = field({ label: "Email", name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com", hint: "For signing in and resetting your password. Never shown to anyone." });
      const pw = field({ label: "Password", name: "password", type: "password", autocomplete: "new-password", hint: `At least ${PASSWORD_MIN} characters, with letters and numbers.` });
      const age = h("input", { type: "checkbox", id: "age-ok", required: true });
      const ageRow = h("label", { class: "check", for: "age-ok" }, age, h("span", null, "I'm 13 or older, or a parent is helping me sign up."));
      const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Create account");

      // Check the username as it's typed.
      let timer = 0;
      username.input.addEventListener("input", () => {
        clearTimeout(timer);
        const name = username.input.value.trim();
        const problem = name ? usernameProblem(name) : null;
        if (problem || !name) return username.setError(problem);
        username.setHint("Checking…");
        timer = window.setTimeout(async () => {
          try {
            const free = await account.usernameAvailable(name);
            if (username.input.value.trim() !== name) return;
            if (free) username.setHint(`${name} is available`, true);
            else username.setError("That username is taken");
          } catch {
            username.setHint("");
          }
        }, 400);
      });
      pw.input.addEventListener("input", () => {
        const p = passwordProblem(pw.input.value);
        if (!pw.input.value) pw.setError(null);
        else if (p) pw.setHint(p);
        else pw.setHint("Strong enough", true);
      });

      const form = h("form", { class: "form", novalidate: true }, username.wrap, display.wrap, email.wrap, pw.wrap, ageRow, formError, submit);
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const u = username.input.value.trim();
        const errs = [
          username.setError(usernameProblem(u)) ?? usernameProblem(u),
          email.setError(emailProblem(email.input.value)) ?? emailProblem(email.input.value),
          pw.setError(passwordProblem(pw.input.value)) ?? passwordProblem(pw.input.value),
        ];
        if (!age.checked) showError("Please confirm the age question");
        if (errs.some(Boolean) || !age.checked) return;
        busy(submit, true, "Create account");
        try {
          const r = await account.signUp({
            email: email.input.value, password: pw.input.value, username: u,
            displayName: display.input.value.trim() || u, redirectTo: returnUrl(),
          });
          if (r.confirmEmail) {
            d.set(
              header("Check your email", "One more step"),
              h("div", { class: "auth-note" }, icon("mail", 28),
                h("p", null, "We sent a link to ", h("b", null, email.input.value.trim()), ". Open it to confirm your account, then sign in.")),
              h("button", { class: "btn btn-primary btn-block", type: "button", onclick: () => show("signin") }, "Go to sign in"),
            );
          } else {
            d.close();
            toast(`Welcome to the club, ${u}!`, "good");
          }
        } catch (err) {
          showError((err as Error).message);
        } finally {
          busy(submit, false, "Create account");
        }
      });
      d.set(
        header("Join", "One account for every game"),
        tabs("signup"),
        h("ul", { class: "perks" },
          h("li", null, icon("cloud", 18), "Your saves and trophies kept in the cloud"),
          h("li", null, icon("user", 18), "Your name and avatar in every game"),
          h("li", null, icon("clock", 18), "Play time and progress on your profile")),
        form,
      );
      setTimeout(() => username.input.focus(), 50);
    } else if (v === "forgot") {
      const email = field({ label: "Email", name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
      const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Send reset link");
      const form = h("form", { class: "form", novalidate: true }, email.wrap, formError, submit,
        h("button", { type: "button", class: "link-btn", onclick: () => show("signin") }, "Back to sign in"));
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const bad = emailProblem(email.input.value);
        email.setError(bad);
        if (bad) return;
        busy(submit, true, "Send reset link");
        try {
          await account.sendPasswordReset(email.input.value, returnUrl());
          d.set(
            header("Check your email", "Reset link sent"),
            h("div", { class: "auth-note" }, icon("mail", 28),
              h("p", null, "If there's an account for ", h("b", null, email.input.value.trim()), ", a link to choose a new password is on its way.")),
            h("button", { class: "btn btn-block", type: "button", onclick: () => show("signin") }, "Back to sign in"),
          );
        } catch (err) {
          showError((err as Error).message);
        } finally {
          busy(submit, false, "Send reset link");
        }
      });
      d.set(header("Forgot password", "We'll email you a link to choose a new one"), form);
      setTimeout(() => email.input.focus(), 50);
    } else {
      const pw = field({ label: "New password", name: "password", type: "password", autocomplete: "new-password", hint: `At least ${PASSWORD_MIN} characters, with letters and numbers.` });
      const submit = h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Save new password");
      const form = h("form", { class: "form", novalidate: true }, pw.wrap, formError, submit);
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const bad = passwordProblem(pw.input.value);
        pw.setError(bad);
        if (bad) return;
        busy(submit, true, "Save new password");
        try {
          await account.updatePassword(pw.input.value);
          d.close();
          toast("Password changed", "good");
        } catch (err) {
          showError((err as Error).message);
        } finally {
          busy(submit, false, "Save new password");
        }
      });
      d.set(header("New password", "Choose a new password for your account"), form);
      setTimeout(() => pw.input.focus(), 50);
    }
  };
  show(view);
  d.open();
}
