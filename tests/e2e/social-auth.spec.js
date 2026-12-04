// Signing in, creating an account, a forgotten password, a new one from the emailed link, and picking a
// username after a first Discord or GitHub sign-in.
import { test, expect, openApp, store, startScreen } from './support.js';
import { fakeServer, member, openLobby, shown, selected, addressIs } from './social-support.js';

const social = (page) => page.locator('section.lobby, .people-forms');
const notice = (page) => social(page).getByRole('status');
const TERMS = /^I am 13 or older and agree to the Terms\s*, Privacy Policy\s*, and Community Guidelines$/;

// The app at `url`; a plain load opens the lobby (a link back from the server opens what it brought itself).
async function open(page, url = '/') {
  await page.goto(url);
  if (url === '/') await openLobby(page);
}

async function openSignIn(page) {
  await open(page);
  await shown(page, 'lobby').getByRole('button', { name: 'Sign in to socialize' }).click();
  return shown(page, 'sign-in');
}

// Back from where a form took you: the form's entry is the drawing now (the lobby beside it is no step), so it's
// the one press that shows no change, and no form comes back to land on.
async function backToTheDrawing(page) {
  await addressIs(page, '/ansi');
  await page.goBack();
  await addressIs(page, '/ansi');
  await selected(page, 'ANSI');
  await expect(page.locator('.people-forms')).toHaveCount(0);
  expect(await store(page, 'project', (p) => !!p.image)).toBe(true);   // the same page all along
}

async function drawingThenSignIn(page, button = 'Sign in to socialize') {
  await openApp(page);
  await openLobby(page);
  await shown(page, 'lobby').getByRole('button', { name: button, exact: true }).click();
}

async function submitSignIn(page) {
  const form = shown(page, 'sign-in');
  await form.getByLabel('Email or username').fill('fan@example.com');
  await form.getByLabel('Password').fill('correct horse battery');
  await form.getByRole('button', { name: 'Sign in', exact: true }).click();
}

// Over a drawing: signing in by email leaves its one dead Back; then, signed out and reloaded, by username.
test('signing in by email and by username, each at its own endpoint, leaving one dead Back', async ({ page }) => {
  const server = await fakeServer(page);

  await test.step('signing in leaves one dead Back, onto the drawing', async () => {
    await drawingThenSignIn(page);
    await submitSignIn(page);
    await expect(shown(page, 'lobby').locator('.you')).toContainText('ansi-fan');
    await backToTheDrawing(page);
  });

  await test.step('sign in by email or by username, each at its own endpoint; back in the lobby as the member', async () => {
    expect(server.sent('POST', '/api/auth/sign-in/email').map((r) => r.body)).toEqual([{ email: 'fan@example.com', password: 'correct horse battery' }]);
    server.me = null;
    await page.reload();
    const form = await openSignIn(page);
    await form.getByLabel('Email or username').fill('ansi-fan');
    await form.getByLabel('Password').fill('correct horse battery');
    await form.getByLabel('Password').press('Enter');
    await expect(shown(page, 'lobby')).toBeVisible();
    expect(server.sent('POST', '/api/auth/sign-in/username').map((r) => r.body)).toEqual([{ username: 'ansi-fan', password: 'correct horse battery' }]);
  });
});

// The Sign in page's own buttons, on one page load each where the providers change: which providers have a button
// first, then the links between the pages, a forgotten password sent from the page the links reach, then a wrong
// password; Discord leaves the page, so it goes last.
test('the Sign in page: the providers\' buttons, the links to the other pages, a wrong password and Continue with Discord', async ({ page }) => {
  let providers = ['github'];
  const server = await fakeServer(page, { 'GET /api/providers': () => [200, { providers }] });
  let form;

  await test.step('only the providers the server has set up get a button', async () => {
    form = await openSignIn(page);
    await expect(form.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Continue with Discord' })).toHaveCount(0);

    providers = [];
    form = await openSignIn(page);
    await expect(form.getByRole('button', { name: /^Continue with/ })).toHaveCount(0);
  });

  await test.step('the sign-in page links to creating an account, a forgotten password and the lobby', async () => {
    await form.getByRole('button', { name: 'Create one' }).click();
    await expect(shown(page, 'create')).toBeVisible();
    await shown(page, 'create').getByRole('button', { name: 'Sign in', exact: true }).click();
    await shown(page, 'sign-in').getByRole('button', { name: 'Forgot your password?' }).click();
    await expect(shown(page, 'forgot')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await expect(shown(page, 'lobby')).toBeVisible();
  });

  await test.step('a forgotten password: the same notice whatever the email', async () => {
    await shown(page, 'lobby').getByRole('button', { name: 'Sign in to socialize' }).click();
    await form.getByRole('button', { name: 'Forgot your password?' }).click();
    const forgot = shown(page, 'forgot');
    for (const email of ['fan@example.com', 'nobody@example.com']) {
      await forgot.getByLabel('Email').fill(email);
      await forgot.getByRole('button', { name: 'Send link' }).click();
      await expect(notice(page)).toBeVisible();
      await notice(page).getByRole('button', { name: 'Dismiss' }).click();
    }
    expect(server.sent('POST', '/api/auth/request-password-reset').map((r) => r.body.email)).toEqual(['fan@example.com', 'nobody@example.com']);
  });

  await test.step('the forgot-password page links back to signing in', async () => {
    await shown(page, 'forgot').getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(shown(page, 'sign-in')).toBeVisible();
  });

  await test.step('a wrong password shows the server\'s words under the form; the login stays, the password is cleared', async () => {
    server.route('POST /api/auth/sign-in/email', () => [401, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }]);
    await form.getByLabel('Email or username').fill('fan@example.com');
    await form.getByLabel('Password').fill('wrong one');
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(notice(page)).toHaveCount(0); // under the form, not at the top as well
    await expect(form.getByLabel('Email or username')).toHaveValue('fan@example.com');
    await expect(form.getByLabel('Password')).toHaveValue('');
  });

  await test.step('Continue with Discord goes to the URL the server returns', async () => {
    providers = ['discord', 'github'];
    await page.route('https://discord.example/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Discord' }));
    form = await openSignIn(page);
    await form.getByRole('button', { name: 'Continue with Discord' }).click();
    await page.waitForURL('https://discord.example/authorize');
    expect(server.sent('POST', '/api/auth/sign-in/social')[0].body.provider).toBe('discord');
  });
});

// Create account, over a drawing. The Terms and Privacy Policy first, with the box unticked; then the names never
// sent, and the server's refusals (put back after); creating the account ends it, and leaves its one dead Back.
test('Create account: the Terms over it, the names never sent, the server\'s refusals, creating it and its one dead Back', async ({ page }) => {
  const server = await fakeServer(page);
  await drawingThenSignIn(page, 'Create one');
  const form = shown(page, 'create');

  await test.step('the Terms and the Privacy Policy open over the app, like About', async () => {
    await form.getByRole('button', { name: 'Terms', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Terms' })).toBeVisible();
    await expect(form.getByRole('checkbox', { name: TERMS })).not.toBeChecked();   // reading them isn't agreeing
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(1);   // the form's own, under them
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Privacy Policy' }).click();
    await page.getByRole('dialog', { name: 'Privacy Policy' }).getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  });

  await test.step('a reserved or guest-shaped username is flagged as you type, and never sent', async () => {
    const username = form.getByLabel('Username');
    const problem = form.locator('p.error');   // what's wrong with the name, under it
    await username.fill('ad'); // too short, but not nagged about yet
    await expect(problem).toHaveCount(0);
    await username.blur();
    await expect(problem).toBeVisible();

    await form.getByLabel('Email').fill('wren@example.com');
    await form.getByLabel('Password').fill('a long new password');
    await form.getByRole('checkbox', { name: TERMS }).check();
    const create = form.getByRole('button', { name: 'Create account' });
    await username.fill('admin');
    await expect(problem).toBeVisible();
    await expect(create).toBeDisabled();
    await username.fill('pixel-wren');
    await expect(problem).toHaveCount(0);
    await expect(create).toBeEnabled();
    expect(server.sent('POST', '/api/auth/sign-up/email')).toHaveLength(0);
  });

  await test.step('TAKEN and PASSWORD_BREACHED show their words under the form, and keep what was typed', async () => {
    server.route('POST /api/auth/sign-up/email', () => [409, { code: 'TAKEN' }]);
    await form.getByLabel('Username').fill('pixel_wren');
    await form.getByLabel('Email').fill('wren@example.com');
    await form.getByLabel('Password').fill('password123');
    await form.getByRole('checkbox', { name: TERMS }).check();
    await form.getByRole('button', { name: 'Create account' }).click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(form.getByLabel('Username')).toHaveValue('pixel_wren');

    server.route('POST /api/auth/sign-up/email', () => [400, { code: 'PASSWORD_BREACHED' }]);
    await form.getByLabel('Username').fill('pixel_wren2');
    await form.getByRole('button', { name: 'Create account' }).click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(form.getByLabel('Password')).toHaveValue('password123');
    await expect(shown(page, 'create')).toBeVisible();
    server.route('POST /api/auth/sign-up/email', ({ username, email }) => {
      server.me = member({ username, name: username, email, emailVerified: false });
      return [200, { token: null }];
    });
  });

  await test.step('create an account: disabled until the terms are agreed to; success is the lobby, asked to confirm the email', async () => {
    await form.getByRole('checkbox', { name: TERMS }).uncheck();
    await form.getByLabel('Username').fill('pixel_wren');
    await form.getByLabel('Email').fill('wren@example.com');
    await form.getByLabel('Password').fill('a long new password');
    const create = form.getByRole('button', { name: 'Create account' });
    await expect(create).toBeDisabled();
    await form.getByRole('checkbox', { name: TERMS }).check();
    await expect(create).toBeEnabled();
    await create.click();

    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(notice(page)).toBeVisible();
    expect(server.sent('POST', '/api/auth/sign-up/email').at(-1).body).toMatchObject({
      username: 'pixel_wren', email: 'wren@example.com', password: 'a long new password', termsAccepted: true,
    });
  });

  await test.step('creating an account leaves one dead Back, onto the drawing', async () => {
    await expect(shown(page, 'lobby').locator('.you')).not.toContainText('guest');
    await backToTheDrawing(page);
  });
});

test('after a first Discord sign-in, pick a username (from the provider\'s name) and agree to the terms', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ username: null, name: 'Pixel Wren!', needsOnboarding: true, providers: ['discord'] }) });
  await open(page, '/?social=signed-in');
  const form = shown(page, 'onboarding');
  const username = form.getByLabel('Username');
  await expect(username).toHaveValue('pixel-wren');
  const go = form.getByRole('button', { name: 'Continue' });
  await expect(go).toBeDisabled();
  await form.getByRole('checkbox', { name: TERMS }).check();
  await username.fill('guest');
  await expect(form.locator('p.error')).toBeVisible();
  await expect(go).toBeDisabled();
  await username.fill('wren');
  await go.click();

  await expect(shown(page, 'lobby')).toBeVisible();
  await expect(shown(page, 'lobby').locator('.you')).toContainText('wren');
  expect(server.sent('POST', '/api/me/onboarding').map((r) => r.body)).toEqual([{ username: 'wren', termsAccepted: true }]);
});

test('onboarding offers no way back half signed in: Cancel and sign out lands on the lobby as a guest', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ username: null, name: 'Quiet Amber Fox', needsOnboarding: true, providers: ['github'] }) });
  await open(page, '/?social=signed-in');
  const form = shown(page, 'onboarding');
  await expect(form.getByLabel('Username')).toHaveValue('quiet'); // the provider's name is guest-shaped
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  await form.getByRole('button', { name: 'Cancel and sign out' }).click();
  await expect(shown(page, 'lobby')).toBeVisible();
  await expect(shown(page, 'lobby').locator('.you .tag')).toHaveText('guest');
  expect(server.sent('POST', '/api/auth/sign-out')).toHaveLength(1);
});

// The reset link: its address holds no token, so a reload of it is the start screen; then the link again, this time
// used.
test('the emailed reset link: its address holds no token, and it sets a new password', async ({ page }) => {
  const server = await fakeServer(page);

  await test.step('the reset address holds no token', async () => {
    await page.goto('/?reset=abc');
    await expect(shown(page, 'reset')).toBeVisible();
    await addressIs(page, '/social/reset');
    expect(page.url()).not.toContain('abc');

    await page.reload();   // the token is gone with it, so the page can't be shown: nothing open, the start screen
    await expect(shown(page, 'reset')).toHaveCount(0);
    await startScreen(page);
    await addressIs(page, '/');
  });

  await test.step('the emailed link (/?reset=tok) sets a new password and lands on Sign in with its notice', async () => {
    await open(page, '/?reset=tok');
    const reset = shown(page, 'reset');
    await reset.getByLabel('New password').fill('a brand new password');
    await reset.getByRole('button', { name: 'Set password' }).click();
    await expect(shown(page, 'sign-in')).toBeVisible();
    await expect(notice(page)).toBeVisible();
    expect(server.sent('POST', '/api/auth/reset-password').map((r) => r.body)).toEqual([{ newPassword: 'a brand new password', token: 'tok' }]);
  });
});

const twoFactorForm = async (page) => {
  const form = await openSignIn(page);
  await form.getByLabel('Email or username').fill('fan@example.com');
  await form.getByLabel('Password').fill('correct horse battery');
  await form.getByRole('button', { name: 'Sign in', exact: true }).click();
  return shown(page, 'two-factor');
};

// Two-factor at sign-in, over a drawing: the codes, wrong and right, sign you in and leave one dead Back; signed out
// and in again, Cancel goes back to Sign in, and then an expired challenge does too.
test('two-factor at sign-in: a wrong code and the right one, its one dead Back, Cancel, and an expired challenge', async ({ page }) => {
  const server = await fakeServer(page, { twoFactor: true });
  await drawingThenSignIn(page);
  const form = shown(page, 'two-factor');

  await test.step('two-factor at sign-in: a wrong code says so under the form, the right one with Trust this computer signs you in', async () => {
    await submitSignIn(page);
    const code = form.getByLabel('Code from your authenticator app');
    await expect(code).toBeFocused();
    await code.fill('000000');
    await form.getByRole('button', { name: 'Verify' }).click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    await expect(code).toHaveValue('');

    await code.fill('123 456');
    await form.getByRole('checkbox', { name: 'Trust this computer for 30 days' }).check();
    await form.getByRole('button', { name: 'Verify' }).click();
    await expect(shown(page, 'lobby').locator('.you')).toContainText('ansi-fan');
    expect(server.sent('POST', '/api/auth/two-factor/verify-totp').map((r) => r.body)).toEqual([
      { code: '000000', trustDevice: false }, { code: '123456', trustDevice: true },
    ]);
    expect(server.trustDevice).toBe(true);
  });

  await test.step('signing in with a code leaves one dead Back, onto the drawing', async () => {
    await backToTheDrawing(page);
  });

  await test.step('two-factor: Cancel goes back to Sign in', async () => {
    await openLobby(page);
    await shown(page, 'lobby').getByRole('button', { name: 'Sign out' }).click();
    await shown(page, 'lobby').getByRole('button', { name: 'Sign in to socialize' }).click();
    await submitSignIn(page);
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(shown(page, 'sign-in')).toBeVisible();
  });

  await test.step('two-factor: an expired challenge goes back to Sign in with its words at the top', async () => {
    server.route('POST /api/auth/two-factor/verify-totp', () => [401, { code: 'INVALID_TWO_FACTOR_COOKIE' }]);
    await submitSignIn(page);
    await form.getByLabel('Code from your authenticator app').fill('123456');
    await form.getByRole('button', { name: 'Verify' }).click();
    await expect(shown(page, 'sign-in')).toBeVisible();
    await expect(notice(page)).toBeVisible();
  });
});

test('two-factor: a backup code works instead', async ({ page }) => {
  const server = await fakeServer(page, { twoFactor: true });
  const form = await twoFactorForm(page);
  await form.getByLabel('Code from your authenticator app').fill('123');
  await form.getByRole('button', { name: 'Use a backup code instead' }).click();
  const code = form.getByLabel('Backup code');
  await expect(code).toHaveValue('');
  await code.fill('wrong-code');
  await form.getByRole('button', { name: 'Verify' }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await form.getByRole('button', { name: 'Use your authenticator app' }).click();
  await expect(form.getByRole('alert')).toHaveCount(0);
  await form.getByRole('button', { name: 'Use a backup code instead' }).click();
  await code.fill('abcde-fghij');
  await form.getByRole('button', { name: 'Verify' }).click();
  await expect(shown(page, 'lobby').locator('.you')).toContainText('ansi-fan');
  expect(server.sent('POST', '/api/auth/two-factor/verify-backup-code').map((r) => r.body.code)).toEqual(['wrong-code', 'abcde-fghij']);
});
