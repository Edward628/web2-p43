// DS-p43-join: creates an account from an invite link with POST /api/register
// (C-001). The token is the part of the link after "#", which the browser never
// sends with a page request. 201 → home; 404 → the link no longer works;
// 409 → the email has an account; anything else, or no answer → server
// unreachable. Text is set with textContent only.
const form = document.getElementById('join');
const name = document.getElementById('name');
const email = document.getElementById('email');
const password = document.getElementById('password');
const passwordHelp = document.getElementById('password-help');
const passwordError = document.getElementById('password-error');
const submit = document.getElementById('submit');
const alertBox = document.getElementById('alert');
const alertTitle = document.getElementById('alert-title');
const alertText = document.getElementById('alert-text');

const MIN_PASSWORD = 10; // the server checks it again

const COPY = {
  badLink: ['Linkul de invitație nu mai este valabil.', 'A expirat sau este incomplet. Cere un link nou de la cine ți l-a trimis.'],
  emailTaken: ['Există deja un cont cu emailul acesta.', 'Intră în cont cu el sau folosește alt email.'],
  unreachable: [
    'Serverul nu răspunde acum.',
    'Dacă n-a fost folosit de ceva vreme, pornirea poate dura până la un minut. Încearcă din nou.',
  ],
};

function showAlert([title, text]) {
  alertTitle.textContent = title;
  alertText.textContent = text;
  alertBox.hidden = false;
}

function setInvalid(field, invalid) {
  if (invalid) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');
}

function setPasswordTooShort(tooShort) {
  setInvalid(password, tooShort);
  passwordHelp.hidden = tooShort;
  passwordError.hidden = !tooShort;
  if (tooShort) password.focus();
}

function setBusy(busy) {
  for (const control of [name, email, password, submit]) control.disabled = busy;
  if (busy) submit.setAttribute('aria-busy', 'true');
  else submit.removeAttribute('aria-busy');
  submit.textContent = busy ? 'Se creează…' : 'Creează contul';
}

function showBadLink() {
  form.hidden = true;
  showAlert(COPY.badLink);
}

const token = () => location.hash.slice(1);

// A link cut short while it was copied is refused before the form is filled in.
function checkLink() {
  alertBox.hidden = true;
  form.hidden = false;
  if (!/^[\w-]{43}$/.test(token())) showBadLink();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  alertBox.hidden = true;
  setInvalid(email, false);
  const tooShort = password.value.length < MIN_PASSWORD;
  setPasswordTooShort(tooShort);
  if (tooShort) return;

  const body = JSON.stringify({
    token: token(), displayName: name.value, email: email.value, password: password.value,
  });
  setBusy(true);
  let res = null;
  try {
    res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    // No answer (offline, or the server is starting): shown below as unreachable.
  }
  if (res && res.ok) {
    location.replace('/'); // not assign: the link with the token leaves the history
    return;
  }

  setBusy(false);
  if (res && res.status === 404) {
    showBadLink();
  } else if (res && res.status === 409) {
    showAlert(COPY.emailTaken);
    setInvalid(email, true);
    email.focus();
  } else {
    showAlert(COPY.unreachable);
  }
});

// Another invite link opened in the same tab changes only the part after "#".
globalThis.addEventListener('hashchange', checkLink);
checkLink();
