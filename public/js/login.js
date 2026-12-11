// DS-p43-login: sends POST /api/auth/login (C-001) and shows the result.
// 200 → home; 401 → wrong email or password; 429 → too many attempts;
// anything else, or no answer → server unreachable. Text is set with
// textContent only.
const form = document.getElementById('login');
const email = document.getElementById('email');
const password = document.getElementById('password');
const submit = document.getElementById('submit');
const alertBox = document.getElementById('alert');
const alertTitle = document.getElementById('alert-title');
const alertText = document.getElementById('alert-text');

const COPY = {
  error: ['Emailul sau parola nu sunt corecte.', 'Verifică-le și încearcă din nou.'],
  rateLimited: ['Prea multe încercări nereușite.', 'Așteaptă un minut, apoi încearcă din nou.'],
  unreachable: [
    'Serverul nu răspunde acum.',
    'Dacă n-a fost folosit de ceva vreme, pornirea poate dura până la un minut. Încearcă din nou.',
  ],
};

function setBusy(busy) {
  email.disabled = busy;
  password.disabled = busy;
  submit.disabled = busy;
  if (busy) submit.setAttribute('aria-busy', 'true');
  else submit.removeAttribute('aria-busy');
  submit.textContent = busy ? 'Se verifică…' : 'Intră în cont';
}

function setInvalid(invalid) {
  for (const field of [email, password]) {
    if (invalid) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', 'alert');
    } else {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
  }
}

function showAlert([title, text]) {
  alertTitle.textContent = title;
  alertText.textContent = text;
  alertBox.hidden = false;
}

function hideAlert() {
  alertBox.hidden = true;
  alertTitle.textContent = '';
  alertText.textContent = '';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideAlert();
  setInvalid(false);
  const body = JSON.stringify({ email: email.value, password: password.value });
  setBusy(true);

  let res = null;
  try {
    res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    // No answer (offline, or the server is starting): shown below as unreachable.
  }
  if (res && res.ok) {
    location.assign('/');
    return;
  }

  setBusy(false);
  password.value = '';
  if (res && res.status === 401) {
    showAlert(COPY.error);
    setInvalid(true);
  } else if (res && res.status === 429) {
    showAlert(COPY.rateLimited);
  } else {
    showAlert(COPY.unreachable);
  }
});
