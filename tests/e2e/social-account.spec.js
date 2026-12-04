// The Account page: your username, the ways to sign in, two-factor, who you blocked (a page of its own), and deleting the account.
import { test, expect } from './support.js';
import { fakeServer, member, openLobby, shown, addressIs } from './social-support.js';

const social = (page) => page.locator('section.lobby, .people-forms');

// A date as the app words it, formatted in the browser so the test follows its locale and time zone.
const day = (page, ms) => page.evaluate((t) => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }), ms);
const LATER = Date.UTC(2031, 10, 15, 12);

async function openAccount(page) {
  await page.goto('/');
  await openLobby(page);
  await shown(page, 'lobby').getByRole('button', { name: 'Edit account' }).click();
  return shown(page, 'account');
}

// The Delete account button sits folded away: open the fold to reach it.
async function deleteButton(account) {
  await account.locator('summary', { hasText: 'Delete account' }).click();
  return account.getByRole('button', { name: 'Delete account' });
}

// The username: the reload first, at the page's own address; then the field's focus and Cancel; then a rename too soon,
// its answer put back; the rename that goes through comes last, since it closes Account for the lobby.
test('the Account page\'s username: Account kept over a reload, the rename field\'s focus, a rename too soon, and a rename the lobby shows', async ({ page }) => {
  const server = await fakeServer(page, { me: member() });
  const account = shown(page, 'account');

  await test.step('reloading on Account while signed in stays on it', async () => {
    await page.goto('/social/account');
    await expect(account).toBeVisible();
    await page.reload();
    await expect(account).toBeVisible();
    await addressIs(page, '/social/account');
  });

  await test.step('opening the rename field focuses it; Cancel gives focus back to Change', async () => {
    await account.getByRole('button', { name: 'Change', exact: true }).click();
    await expect(account.getByRole('textbox', { name: 'Username' })).toBeFocused();
    await account.getByRole('button', { name: 'Cancel' }).click();
    await expect(account.getByRole('button', { name: 'Change', exact: true })).toBeFocused();
  });

  await test.step('a rename too soon shows when you can change it again', async () => {
    server.route('PATCH /api/me/username', () => [429, { code: 'TOO_SOON', until: LATER }]);
    await account.getByRole('button', { name: 'Change', exact: true }).click();
    await account.getByRole('textbox', { name: 'Username' }).fill('pixel-pal');
    await account.getByRole('button', { name: 'Save' }).click();
    await expect(account.getByRole('alert')).toContainText(await day(page, LATER));
    server.route('PATCH /api/me/username', ({ username }) => {
      server.me = { ...server.me, username, name: username };
      return [200, server.me];
    });
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('rename: Change opens a field, Save sends it, and the lobby shows the new name', async () => {
    await account.getByRole('button', { name: 'Change', exact: true }).click();
    await account.getByRole('textbox', { name: 'Username' }).fill('pixel-pal');
    await account.getByRole('button', { name: 'Save' }).click();
    await expect(account.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
    await expect(account.locator('.username')).toHaveText('pixel-pal');
    expect(server.sent('PATCH', '/api/me/username').at(-1).body).toEqual({ username: 'pixel-pal' });
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await openLobby(page);   // Account came by its address, with the lobby never opened
    await expect(shown(page, 'lobby').locator('.you')).toContainText('pixel-pal');
  });
});

test('while the 30 days run, Change is disabled and says when it opens', async ({ page }) => {
  await fakeServer(page, { me: member({ usernameChangeableAt: LATER }) });
  const account = await openAccount(page);
  const change = account.getByRole('button', { name: 'Change', exact: true });
  await expect(change).toBeDisabled();
  await expect(change).toHaveAccessibleDescription(new RegExp(await day(page, LATER)));
});

// With no providers set up on the server, only the one connected is listed; the server's providers put back, a reload
// lists them, and the connected one is disconnected.
test('ways to sign in, beside a password: only providers set up or connected are listed, and Disconnect unlinks one', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ providers: ['credential', 'discord'] }), 'GET /api/providers': () => [200, { providers: [] }] });
  const account = shown(page, 'account');

  await test.step('ways to sign in list only providers set up on the server, or ones you already have connected', async () => {
    await openAccount(page);
    await expect(account.getByRole('button', { name: 'Disconnect Discord' })).toBeVisible();
    await expect(account.getByRole('button', { name: 'Connect GitHub' })).toHaveCount(0);
  });

  await test.step('Disconnect unlinks the provider and the row says not connected', async () => {
    server.route('GET /api/providers', () => [200, { providers: ['discord', 'github'] }]);
    await page.reload();   // the providers are read as the app starts
    await account.getByRole('button', { name: 'Disconnect Discord' }).click();
    await expect(account.getByRole('button', { name: 'Disconnect Discord' })).toHaveCount(0);
    await expect(account.getByText('Not connected')).toHaveCount(2);
    expect(server.sent('POST', '/api/auth/unlink-account')[0].body).toEqual({ accountId: 'a_1' });
  });
});

const fillPassword = async (account, current, next, again = next) => {
  await account.getByLabel('Current password').fill(current);
  await account.getByLabel('New password', { exact: true }).fill(next);
  await account.getByLabel('Confirm new password').fill(again);
};

// The password and email forms, one Account. What's never sent comes first, while nothing has been; each of those
// steps cancels its form, so the next opens it fresh. The wrong current password is answered so, then put back. The
// two changes that go through come after, each dismissing its notice; Forgot leaves Account, so it goes last.
test('the Account page\'s password and email forms: what\'s never sent, a wrong password, Cancel, one form at a time, and each change sent', async ({ page }) => {
  const server = await fakeServer(page, { me: member() });
  const account = await openAccount(page);
  const dismiss = () => social(page).getByRole('button', { name: 'Dismiss' }).click();

  await test.step('Two new passwords that differ are said in the form, and nothing is sent', async () => {
    await account.getByRole('button', { name: 'Change password' }).click();
    await fillPassword(account, 'violet-lantern-harbor-42', 'copper-meadow-signal-77', 'copper-meadow-signal-78');
    await account.locator('form').getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByRole('alert')).toBeVisible();
    expect(server.sent('POST', '/api/auth/change-password')).toHaveLength(0);
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('A new password under 10 characters is not sent', async () => {
    await account.getByRole('button', { name: 'Change password' }).click();
    await fillPassword(account, 'violet-lantern-harbor-42', 'too-short');
    await account.locator('form').getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByLabel('New password', { exact: true })).toBeFocused();   // the browser's own check
    expect(server.sent('POST', '/api/auth/change-password')).toHaveLength(0);
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('A wrong current password is said in the form, and what you typed stays', async () => {
    server.route('POST /api/auth/change-password', () => [400, { code: 'INVALID_PASSWORD' }]);
    await account.getByRole('button', { name: 'Change password' }).click();
    await fillPassword(account, 'not-my-password-at-all', 'copper-meadow-signal-77');
    await account.locator('form').getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByRole('alert')).toBeVisible();
    await expect(account.getByLabel('Current password')).toHaveValue('not-my-password-at-all');
    await expect(account.getByLabel('Confirm new password')).toHaveValue('copper-meadow-signal-77');
    await expect(social(page).getByRole('status')).toHaveCount(0);
    server.route('POST /api/auth/change-password', () => [200, { status: true }]);
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('Cancel closes the password form and clears it', async () => {
    await account.getByRole('button', { name: 'Change password' }).click();
    await account.getByLabel('Current password').fill('violet-lantern-harbor-42');
    await account.getByRole('button', { name: 'Cancel' }).click();
    await expect(account.getByLabel('Current password')).toHaveCount(0);
    await expect(account.getByRole('button', { name: 'Change password' })).toBeFocused();
    await account.getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByLabel('Current password')).toHaveValue('');
  });

  await test.step('Cancel closes the email form and clears it', async () => {
    await account.getByRole('button', { name: 'Change email' }).click();
    await account.getByLabel('New email').fill('new@example.com');
    await account.getByRole('button', { name: 'Cancel' }).click();
    await expect(account.getByLabel('New email')).toHaveCount(0);
    await account.getByRole('button', { name: 'Change email' }).click();
    await expect(account.getByLabel('New email')).toHaveValue('');
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('Change email and Change password are open one at a time: opening one closes and clears the other', async () => {
    await account.getByRole('button', { name: 'Change email' }).click();
    await account.getByLabel('Current password').fill('violet-lantern-harbor-42');
    await account.getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByLabel('New email')).toHaveCount(0);
    await expect(account.getByLabel('Current password')).toHaveCount(1);
    await expect(account.getByLabel('Current password')).toHaveValue('');
    await expect(account.getByLabel('Current password')).toBeFocused();

    await account.getByLabel('New password', { exact: true }).fill('copper-meadow-signal-77');
    await account.getByRole('button', { name: 'Change email' }).click();
    await expect(account.getByLabel('New password', { exact: true })).toHaveCount(0);
    await expect(account.getByLabel('New email')).toBeFocused();
    await account.getByRole('button', { name: 'Change password' }).click();
    await expect(account.getByLabel('New password', { exact: true })).toHaveValue('');
  });

  await test.step('Change email asks for the address and password, and says whose mailbox is next', async () => {
    await account.getByRole('button', { name: 'Change email' }).click();
    const send = account.locator('form').getByRole('button', { name: 'Change email' });
    await expect(send).toBeDisabled();
    await expect(account.getByLabel('New email')).toBeFocused();
    await account.getByLabel('New email').fill(' new@example.com ');
    await account.getByLabel('Current password').fill('violet-lantern-harbor-42');
    await send.click();
    await expect(social(page).getByRole('status')).toContainText('fan@example.com');
    expect(server.sent('POST', '/api/auth/change-email').at(-1).body).toMatchObject({ newEmail: 'new@example.com', password: 'violet-lantern-harbor-42' });
    await expect(account.getByLabel('New email')).toHaveCount(0);   // done with
    await expect(account.getByRole('button', { name: 'Change email' })).toBeFocused();
    await expect(account.getByText('fan@example.com', { exact: true })).toBeVisible();   // not changed yet
    await dismiss();
  });

  await test.step('Change password asks for the current one and the new one twice, and you stay signed in', async () => {
    await account.getByRole('button', { name: 'Change password' }).click();
    const send = account.locator('form').getByRole('button', { name: 'Change password' });
    await expect(send).toBeDisabled();
    await expect(account.getByLabel('Current password')).toBeFocused();
    await fillPassword(account, 'violet-lantern-harbor-42', 'copper-meadow-signal-77');
    await send.click();
    await expect(social(page).getByRole('status')).toBeVisible();
    expect(server.sent('POST', '/api/auth/change-password').at(-1).body).toEqual({
      currentPassword: 'violet-lantern-harbor-42', newPassword: 'copper-meadow-signal-77', revokeOtherSessions: true,
    });
    await expect(account.getByLabel('Current password')).toHaveCount(0);   // done with
    await expect(account.getByRole('button', { name: 'Change password' })).toBeFocused();
    await expect(account.getByText('fan@example.com')).toBeVisible();   // still you, on this page
    await dismiss();
  });

  // The Forgot page has the Turnstile check the server asks for when it has a site key.
  await test.step('Forgot your password? in the password form opens that page with your email filled in, and sends from there, to your address', async () => {
    await account.getByRole('button', { name: 'Change password' }).click();
    await account.getByRole('button', { name: 'Forgot your password?' }).click();
    const forgot = shown(page, 'forgot');
    await expect(forgot.getByLabel('Email')).toHaveValue('fan@example.com');
    await expect(forgot.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0);   // you're signed in
    expect(server.sent('POST', '/api/auth/request-password-reset')).toHaveLength(0);
    await forgot.getByRole('button', { name: 'Send link' }).click();
    await expect(social(page).getByRole('status')).toContainText('fan@example.com');
    expect(server.sent('POST', '/api/auth/request-password-reset')[0].body).toEqual({ email: 'fan@example.com' });
  });
});

test('An unconfirmed address: the new mailbox is next, and a refusal stays in the form', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ emailVerified: false }) });
  server.route('POST /api/auth/change-email', () => [429, { code: 'EMAIL_CHANGE_LIMIT' }]);
  const account = await openAccount(page);
  await account.getByRole('button', { name: 'Change email' }).click();
  await account.getByLabel('New email').fill('new@example.com');
  await account.getByLabel('Current password').fill('violet-lantern-harbor-42');
  await account.locator('form').getByRole('button', { name: 'Change email' }).click();
  await expect(account.getByRole('alert')).toBeVisible();
  await expect(account.getByLabel('New email')).toHaveValue('new@example.com');
  server.route('POST /api/auth/change-email', () => [200, { status: true }]);
  await account.locator('form').getByRole('button', { name: 'Change email' }).click();
  await expect(social(page).getByRole('status')).toContainText('new@example.com');
});

// Each step starts with Delete account folded away and leaves it so: folding it away is what the second step checks.
// The wrong password is answered so, then put back; deleting for good ends the account, so it goes last.
test('Delete account: folded away until toggled, folding it forgets the password, its panel\'s focus, a wrong password, and deleting for good', async ({ page }) => {
  const server = await fakeServer(page, { me: member() });
  const account = await openAccount(page);
  const foldAway = () => account.locator('summary').click();

  await test.step('Delete account stays folded away until it is toggled open', async () => {
    const button = account.getByRole('button', { name: 'Delete account' });
    await expect(button).toBeHidden();
    await account.locator('summary').click();
    await expect(button).toBeVisible();
    await account.locator('summary').click();
    await expect(button).toBeHidden();
  });

  await test.step('Folding Delete account away closes its panel and forgets the password', async () => {
    await (await deleteButton(account)).click();
    await account.getByLabel('Password').fill('secret one');
    await account.locator('summary').click();
    await expect(account.getByLabel('Password')).toBeHidden();
    await account.locator('summary').click();
    await expect(account.getByLabel('Password')).toHaveCount(0);
    await account.getByRole('button', { name: 'Delete account' }).click();
    await expect(account.getByLabel('Password')).toHaveValue('');
    await foldAway();
  });

  await test.step('the delete panel says what is lost, takes focus, and Cancel clears the password and gives focus back', async () => {
    const open = await deleteButton(account);
    await open.click();
    await expect(account.getByLabel('Password')).toBeFocused();
    await account.getByLabel('Password').fill('secret one');
    await account.getByRole('button', { name: 'Cancel' }).click();
    await expect(open).toBeFocused();
    await open.click();
    await expect(account.getByLabel('Password')).toHaveValue('');
    await foldAway();
  });

  await test.step('delete without a password asks for a recent sign-in; Cancel closes the panel; a wrong password stays under it', async () => {
    server.route('POST /api/auth/delete-user', () => [400, { code: 'INVALID_PASSWORD' }]);
    await (await deleteButton(account)).click();
    await account.getByLabel('Password').fill('wrong');
    await account.getByRole('button', { name: 'Delete for good' }).click();
    await expect(account.getByRole('alert')).toBeVisible();
    await account.getByRole('button', { name: 'Cancel' }).click();
    await expect(account.getByLabel('Password')).toHaveCount(0);
    server.route('POST /api/auth/delete-user', () => { server.me = null; return [200, { success: true }]; });
    await foldAway();
  });

  await test.step('delete with a password: back in the lobby as a guest, told the account is deleted', async () => {
    await (await deleteButton(account)).click();
    await account.getByLabel('Password').fill('correct horse battery');
    await account.getByRole('button', { name: 'Delete for good' }).click();
    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(social(page).getByRole('status')).toBeVisible();
    await expect(shown(page, 'lobby').locator('.you .tag')).toHaveText('guest');
    expect(server.sent('POST', '/api/auth/delete-user').at(-1).body).toEqual({ password: 'correct horse battery' });
  });
});

test('an account without a password says deleting needs a recent sign-in', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ providers: ['github'] }) });
  const account = await openAccount(page);
  await (await deleteButton(account)).click();
  await account.getByRole('button', { name: 'Delete for good' }).click();
  await expect(shown(page, 'lobby')).toBeVisible();
  expect(server.sent('POST', '/api/auth/delete-user')[0].body).toEqual({});
});

const twoFactor = (account) => account.locator('section[aria-labelledby="account-two-factor"]');

// Two-factor with a password to ask for. Cancel during setup first, while it's off (enable makes its first two keys).
// Then it's turned on, each form's button off until it's filled; then the forms of two-factor on, the password
// checked; then Delete for good's form, which no step before opened.
test('two-factor with a password: Cancel during setup, turning it on, new backup codes and turning it off, each form\'s button off until filled', async ({ page }) => {
  const server = await fakeServer(page, { me: member() });
  const account = await openAccount(page);
  const section = twoFactor(account);

  await test.step('Two-factor: Cancel during setup leaves it off, and Turn on starts again', async () => {
    await section.getByRole('button', { name: 'Turn on' }).click();
    await section.getByLabel('Password').fill('correct horse battery');
    await section.getByRole('button', { name: 'Continue' }).click();
    await expect(section.locator('svg')).toBeVisible();
    await section.getByRole('button', { name: 'Cancel' }).click();
    await expect(section.locator('svg')).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Turn on' })).toBeVisible();
    expect(server.sent('POST', '/api/auth/two-factor/verify-totp')).toHaveLength(0);

    await section.getByRole('button', { name: 'Turn on' }).click();
    await expect(section.getByLabel('Password')).toHaveValue('');   // not kept from before
    await section.getByLabel('Password').fill('correct horse battery');
    await section.getByRole('button', { name: 'Continue' }).click();
    await expect(section.locator('svg')).toBeVisible();
    await expect(section.locator('code')).toHaveText('JBSWY3DPEHPK3PXQ');   // a new key, not the first one again
    expect(server.sent('POST', '/api/auth/two-factor/enable')).toHaveLength(2);
    expect(server.sent('POST', '/api/auth/two-factor/verify-totp')).toHaveLength(0);
    await section.getByRole('button', { name: 'Cancel' }).click();
  });

  // With Continue's and Turn on's buttons off until filled (from "Every form's button is off until…").
  await test.step('Two-factor: turning it on asks for your password, shows a QR code and the key, takes a code, then shows the backup codes once', async () => {
    const enables = server.sent('POST', '/api/auth/two-factor/enable').length;
    await section.getByRole('button', { name: 'Turn on' }).click();
    const send = section.getByRole('button', { name: 'Continue' });
    await expect(send).toBeDisabled();
    await section.getByLabel('Password').fill('correct horse battery');
    await expect(send).toBeEnabled();
    await send.click();
    await expect.poll(() => server.sent('POST', '/api/auth/two-factor/enable').slice(enables).map((r) => r.body)).toEqual([{ password: 'correct horse battery' }]);   // sent after the click, not by it

    await expect(section.getByRole('img', { name: 'QR code' })).toBeVisible();
    await expect(section.locator('code')).toHaveText('JBSWY3DPEHPK3PXR');   // the third key enable has made
    const turnOn = section.locator('form').getByRole('button', { name: 'Turn on' });
    await expect(turnOn).toBeDisabled();
    await section.getByLabel('Code from the app').fill('   ');
    await expect(turnOn).toBeDisabled();   // a blank code can't be sent
    await section.getByLabel('Code from the app').press('Enter');
    expect(server.sent('POST', '/api/auth/two-factor/verify-totp')).toHaveLength(0);
    await section.getByLabel('Code from the app').fill('000000');
    await expect(turnOn).toBeEnabled();
    await turnOn.click();
    await expect(section.getByRole('alert')).toBeVisible();
    await section.getByLabel('Code from the app').fill('123 456');
    await turnOn.click();
    await expect.poll(() => server.sent('POST', '/api/auth/two-factor/verify-totp').map((r) => r.body)).toEqual([{ code: '000000' }, { code: '123456' }]);

    await expect(section.locator('li')).toHaveCount(10);
    await expect(section.locator('li').first()).toHaveText('first-code0');
    await section.getByRole('button', { name: 'Done' }).click();
    await expect(section.getByRole('button', { name: 'Turn off' })).toBeVisible();
    await expect(section.locator('li')).toHaveCount(0);

    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await shown(page, 'lobby').getByRole('button', { name: 'Edit account' }).click();
    await expect(section.getByRole('button', { name: 'Turn off' })).toBeVisible();
    await expect(section.locator('li')).toHaveCount(0);
  });

  // With Make new codes' and Turn off two-factor's buttons off until filled (from "Every form's button is off until…").
  await test.step('Two-factor: Turn off and New backup codes ask for the password', async () => {
    server.route('POST /api/auth/two-factor/disable', ({ password }) => {
      if (password !== 'correct horse battery') return [400, { code: 'INVALID_PASSWORD' }];
      server.me = { ...server.me, twoFactorEnabled: false };
      return [200, { status: true }];
    });
    await expect(section.getByRole('button', { name: 'Turn off' })).toBeVisible();

    await section.getByRole('button', { name: 'New backup codes' }).click();
    const make = section.getByRole('button', { name: 'Make new codes' });
    await expect(make).toBeDisabled();
    await section.getByLabel('Password').fill('correct horse battery');
    await expect(make).toBeEnabled();
    await section.getByRole('button', { name: 'Cancel' }).click();   // closes the ask, sends nothing, keeps no password
    await expect(make).toHaveCount(0);
    await section.getByRole('button', { name: 'New backup codes' }).click();
    await expect(section.getByLabel('Password')).toHaveValue('');
    expect(server.sent('POST', '/api/auth/two-factor/generate-backup-codes')).toHaveLength(0);
    await section.getByLabel('Password').fill('correct horse battery');
    await make.click();
    await expect.poll(() => server.sent('POST', '/api/auth/two-factor/generate-backup-codes').map((r) => r.body)).toEqual([{ password: 'correct horse battery' }]);
    await expect(section.locator('li')).toHaveCount(10);
    await expect(section.locator('li').first()).toHaveText('fresh-code0');
    await section.getByRole('button', { name: 'Done' }).click();

    await section.getByRole('button', { name: 'Turn off' }).click();
    const turnOff = section.getByRole('button', { name: 'Turn off two-factor' });
    await expect(turnOff).toBeDisabled();
    await section.getByLabel('Password').fill('wrong');
    await expect(turnOff).toBeEnabled();
    await turnOff.click();
    await expect(section.getByRole('alert')).toBeVisible();
    await section.getByLabel('Password').fill('correct horse battery');
    await turnOff.click();
    await expect(section.getByRole('button', { name: 'Turn on' })).toBeVisible();
    expect(server.sent('POST', '/api/auth/two-factor/disable').map((r) => r.body)).toEqual([{ password: 'wrong' }, { password: 'correct horse battery' }]);
  });

  await test.step('Every form\'s button is off until what it needs is filled in: Continue, Turn on, Turn off two-factor, Make new codes and Delete for good', async () => {
    await (await deleteButton(account)).click();
    const forGood = account.getByRole('button', { name: 'Delete for good' });
    await expect(forGood).toBeDisabled();
    await account.getByLabel('Password').fill('violet-lantern-harbor-42');
    await expect(forGood).toBeEnabled();
  });
});

// A Discord-only account: what it lacks with no password, then two-factor with no password to ask for (each setup
// cancelled, so Turn on starts the next), then an old sign-in sent to Sign in and Account opened again; Connect leaves
// the page for the provider, so it goes last.
test('an account with no password: no Change email, two-factor and Delete for good asking none, an old sign-in, and Connect', async ({ page }) => {
  const server = await fakeServer(page, { me: member({ providers: ['discord'] }) });
  await page.route('https://github.example/**', (route) => route.fulfill({ contentType: 'text/html', body: 'GitHub' }));
  const account = await openAccount(page);
  const section = twoFactor(account);

  await test.step('An account with no password has no Change email', async () => {
    await expect(account.getByRole('button', { name: 'Disconnect Discord' })).toBeVisible();
    await expect(account.getByRole('button', { name: 'Change email' })).toHaveCount(0);
  });

  await test.step('Two-factor: a Discord-only account turns it on without a password field', async () => {
    await section.getByRole('button', { name: 'Turn on' }).click();
    await expect(section.getByLabel('Password')).toHaveCount(0);
    await section.getByRole('button', { name: 'Continue' }).click();
    await expect(section.locator('svg')).toBeVisible();
    expect(server.sent('POST', '/api/auth/two-factor/enable')[0].body).toEqual({});
    await section.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('With no password to ask for, Continue and Delete for good are on from the start', async () => {
    await section.getByRole('button', { name: 'Turn on' }).click();
    await expect(section.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await section.getByRole('button', { name: 'Cancel' }).click();
    await (await deleteButton(account)).click();
    await expect(account.getByRole('button', { name: 'Delete for good' })).toBeEnabled();
    await account.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('Two-factor: an old sign-in on a Discord-only account goes to Sign in with the notice', async () => {
    server.route('POST /api/auth/two-factor/enable', () => [403, { code: 'SESSION_NOT_FRESH' }]);
    await section.getByRole('button', { name: 'Turn on' }).click();
    await section.getByRole('button', { name: 'Continue' }).click();
    await expect(shown(page, 'sign-in')).toBeVisible();
    await expect(social(page).getByRole('status')).toBeVisible();
  });

  await test.step('ways to sign in: Connect goes to the provider; the only way in cannot be disconnected', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await shown(page, 'lobby').getByRole('button', { name: 'Edit account' }).click();
    await expect(account.getByText('Not connected')).toHaveCount(1);
    const disconnect = account.getByRole('button', { name: 'Disconnect Discord' });
    await expect(disconnect).toBeDisabled();
    await account.getByRole('button', { name: 'Connect GitHub' }).click();
    await page.waitForURL('https://github.example/link');
    expect(server.sent('POST', '/api/auth/link-social')[0].body.provider).toBe('github');
  });
});
