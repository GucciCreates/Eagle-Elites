import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { office } from './office-tables';

const PHONE = { width: 360, height: 780 };
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, animations: 'disabled', fullPage: true });
};
const card = (page: Page, n: string) => page.getByRole('article', { name: `${n} Departure` });
const van = (page: Page, number: string) => page.getByRole('article', { name: `Van ${number}` });

test.describe('the office', () => {
  test.beforeEach(async ({ context }) => signIn(context));

  test('chooses vans for a departure, sends them, and changes one', async ({ page }) => {
    const errors = trackErrors(page);
    const { calls } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard');
    await page.getByRole('button', { name: 'Dispatcher View', exact: true }).click();
    await expect(card(page, '1st')).toContainText('Choose vans');
    await expect(card(page, '1st').getByLabel('Summary')).toContainText('Total #6M4F2Hassan Abdal2Taxila2Wah Cantt2');
    await expect(card(page, '2nd')).toContainText('Still open');
    // Each university has its own time and votes.
    await expect(card(page, '2nd').getByRole('row')).toHaveText(['UniversityTimeVotes', 'Air University2:35 PM03', 'NUST2:45 PM02']);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-home');
    await card(page, '1st').getByRole('button', { name: /^Assign Van/ }).click();
    await expect(page.getByRole('heading', { name: '12:35 PM departure' })).toBeVisible();

    // A whole area at once. Nothing can be sent while someone has no van.
    const send = page.getByRole('button', { name: /^Send (anyway|vans)/ });
    await page.getByLabel('Van for Wah Cantt').selectOption('v2');
    await page.getByLabel('Van for Taxila').selectOption('v2');
    await expect(page.getByText('1 more than the seats. Move some students to another van.')).toBeVisible();
    await expect(page.getByText('2 students still need a van.')).toBeVisible();
    await expect(send).toBeDisabled();
    await page.getByLabel('Van for Hassan Abdal').selectOption('v1');
    await expect(page.getByRole('button', { name: 'Send anyway, 1 extra' })).toBeEnabled();
    await shot(page, 'office-extra');

    // One student to the other van: both fit.
    await page.getByText('Names').nth(1).click();
    await page.getByLabel('Van for Student B').selectOption('v1');
    await expect(page.getByLabel('Van for Taxila')).toHaveValue('several');
    await expect(van(page, '101')).toContainText('3 of 4 seats');
    await expect(van(page, '101')).toContainText('Coaster, Driver One');
    await page.getByRole('button', { name: 'Send vans to students' }).click();
    await expect(page.getByText('6 students got an alert with their van')).toBeVisible();
    await expect(page.getByText('Sent. Each student sees only their own van.')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-sent');
    await page.setViewportSize({ width: 1280, height: 860 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-computer');
    await page.setViewportSize(PHONE);

    // The other van's times: 202 is out, so it can't do the 2:35 PM.
    await van(page, '101').getByRole('button', { name: 'Running late' }).click();
    await page.getByRole('button', { name: '15 minutes' }).click();
    await expect(van(page, '101')).toContainText('15 minutes late');
    expect(calls.at(-1)).toEqual({ name: 'set_van_late', body: { p_date: '2026-12-09', p_time: 'd1', p_van: 'v1', p_minutes: 15 } });
    await van(page, '101').getByLabel('Road').selectOption('Margalla Road');
    await expect.poll(() => calls.at(-1)?.name).toBe('set_van_road');
    await van(page, '202').getByRole('button', { name: 'Change van' }).click();
    await page.getByRole('button', { name: '303, Hiace, 17 free seats' }).click();
    await expect(page.getByText(/Something changed after you sent the vans/)).toBeVisible();
    await page.getByRole('button', { name: 'Send again' }).click();
    await expect(page.getByText('3 students got an alert with their van')).toBeVisible();

    await page.getByRole('button', { name: 'What students see' }).click();
    await expect(page.getByRole('dialog')).toContainText('Leaves at 12:35 PM');
    await shot(page, 'office-preview');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'WhatsApp list' }).click();
    await expect(page.getByRole('dialog')).toContainText('Van 101, Coaster, Driver One (3: 3 male, 0 female)');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

    // A van that is out can't be picked for a trip half an hour from it; the phone's Back button works.
    await page.goBack();
    await card(page, '2nd').getByRole('button', { name: /^Assign Van/ }).click();
    await expect(page.getByLabel('Van for Wah Cantt').locator('option[value=v3]')).toHaveText('303, 17 free');
    await page.getByLabel('Van for Wah Cantt').selectOption('v3');
    await page.goBack();
    await card(page, '3rd').getByRole('button', { name: /^Assign Van/ }).click();
    await expect(page.getByLabel('Van for Wah Cantt').locator('option[value=v3]')).toBeDisabled();
    await expect(page.getByLabel('Van for Wah Cantt').locator('option[value=v3]')).toHaveText('303, out at 2:35 PM');
    expect(errors).toEqual([]);
  });

  test('the picture: a task with its date, times for each university, publish and revoke', async ({ page }) => {
    const { calls, state } = await office(page);
    await page.setViewportSize({ width: 1500, height: 1000 });
    await page.goto('/admin/dashboard');
    const box = page.getByRole('dialog');
    const row = (name: string) => page.getByRole('row').filter({ hasText: name });
    await expect(row('Regular Session')).toContainText('Every dayPublished');
    await page.getByLabel('Task Name').first().fill('Exam Session');
    await page.getByLabel('Date', { exact: true }).fill('2026-12-10');
    state.problem = 'There is already a plan called Exam Session.';
    await page.getByRole('button', { name: 'Create Task' }).click();
    await expect(page.getByRole('form', { name: 'Create a Task' }).getByRole('alert')).toHaveText(state.problem);
    state.problem = null;
    await page.getByRole('button', { name: 'Create Task' }).click();
    await expect(row('Exam Session')).toContainText('10/12Not published');
    expect(calls.at(-1)).toEqual({ name: 'save_task', body: { p_id: null, p_name: 'Exam Session', p_day: '2026-12-10', p_from: null } });

    // Its own times, a university at a time.
    await expect(page.getByRole('heading', { name: 'Departure Timings: Exam Session' })).toBeVisible();
    const second = page.getByRole('form', { name: '2nd departure' });
    await expect(second.getByLabel('2nd departure, university 2')).toHaveValue('NUST');
    await second.getByLabel('2nd departure, time 2').fill('14:50');
    await second.getByRole('button', { name: 'Create More' }).click();
    await second.getByRole('button', { name: 'Save' }).click();
    await expect(second.getByRole('alert')).toHaveText('Choose a university for each time.');
    await second.getByLabel('2nd departure, university 3').selectOption('Bahria University');
    await second.getByLabel('2nd departure, time 3').fill('15:00');
    await second.getByRole('button', { name: 'Save' }).click();
    await expect(second.getByRole('button', { name: 'Save' })).toHaveCount(0);
    expect(calls.at(-1)).toEqual({ name: 'save_departure', body: { p_id: 'p1d2', p_plan: 'p1', p_leaves: '14:35', p_closes: '11:30', p_universities: [{ name: 'Air University', at: '14:35' }, { name: 'NUST', at: '14:50' }, { name: 'Bahria University', at: '15:00' }] } });
    await page.getByRole('button', { name: 'Add Departure' }).click();
    const fifth = page.getByRole('form', { name: '5th departure' });
    await fifth.getByLabel('5th departure, time 1').fill('18:30');
    await fifth.getByLabel('Students can change until').fill('15:00');
    await fifth.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('form', { name: /departure$/ })).toHaveCount(5);
    expect(calls.at(-1)!.body).toEqual({ p_id: null, p_plan: 'p1', p_leaves: '18:30', p_closes: '15:00', p_universities: [] });

    await page.getByRole('button', { name: 'Publish Exam Session' }).click();
    await expect(box.getByLabel('First day')).toHaveValue('2026-12-10');
    await box.getByRole('button', { name: 'Publish and tell students' }).click();
    await expect(page.getByText('Published. 3 students got an alert to pick a time.')).toBeVisible();
    await expect(row('Exam Session')).toContainText('10/12Published');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'picture-home');
    await page.setViewportSize(PHONE);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'picture-home-phone');
    await page.getByRole('button', { name: 'Dispatcher View of Exam Session' }).click();
    await expect(page.getByText(/^Exam Session, Thursday 10 December/)).toBeVisible();
    await page.goBack();
    await page.getByRole('button', { name: 'Revoke Exam Session' }).click();
    await box.getByRole('button', { name: 'Revoke it' }).click();
    await expect(row('Exam Session')).toContainText('10/12Not published');
  });

  test('revoking a task after a departure has left: today stays, the coming days don’t', async ({ page }) => {
    const { calls } = await office(page, { exam: ['2026-12-09', '2026-12-10', '2026-12-11'] });
    await page.goto('/admin/dashboard');
    const row = page.getByRole('row', { name: /Exam Session/ });
    const box = page.getByRole('dialog');
    await row.getByRole('button', { name: 'Revoke Exam Session' }).click();
    await expect(box).toContainText('Students whose time changes get one alert.');
    await expect(box).toContainText('If a departure has already left today, today stays as it is.');
    await box.getByRole('button', { name: 'Revoke it' }).click();
    await expect(page.getByText('Exam Session is revoked from tomorrow. Today can’t change any more.')).toBeVisible();
    await expect(row).toContainText('09/12Published');
    expect(calls.filter((call) => call.name === 'revoke_task')).toHaveLength(1);
  });

  test('the picture: vans side by side, a setup to use again, and set for departure', async ({ page }) => {
    const { calls } = await office(page);
    await page.setViewportSize({ width: 1500, height: 1000 });
    await page.goto('/admin/dashboard');
    await page.getByRole('button', { name: 'Assign Vehicle', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Assign Vehicle' });
    const box = page.getByRole('dialog');
    await panel.getByRole('button', { name: 'Set for Departure' }).click();
    await expect(panel.getByRole('alert')).toHaveText('Choose a vehicle for van 1.');
    await panel.getByLabel('No of Vans').fill('2');
    await panel.getByLabel('Vehicle of van 1').selectOption('v1');
    await panel.getByLabel('Vehicle of van 2').selectOption('v2');
    await expect(panel.getByLabel('Vehicle of van 2').locator('option[value=v1]')).toBeDisabled();
    await panel.getByRole('group', { name: 'Drop-off of van 1' }).getByLabel('Wah Cantt').check();
    await panel.getByRole('group', { name: 'Drop-off of van 2' }).getByLabel('Taxila').check();
    await panel.getByLabel('Comment for van 1').fill('Shuttle van for society');
    await expect(panel.getByText('No van yet for Student C, Student F.')).toBeVisible();
    await panel.getByRole('button', { name: 'Set for Departure' }).click();
    await expect(box).toContainText('These 2 students have no van: Student C, Student F.');
    await expect(box.getByRole('button', { name: /tell students$/ })).toHaveCount(0);
    await box.getByRole('button', { name: 'Back' }).click();
    await panel.getByRole('group', { name: 'Drop-off of van 1' }).getByLabel('Hassan Abdal').check();
    await panel.getByLabel('Task Name').fill('2 vans arranged');
    await panel.getByRole('button', { name: 'Save this setup' }).click();
    await expect(panel.getByLabel('2 vans arranged', { exact: true })).toBeVisible();
    await panel.getByRole('button', { name: 'Set for Departure' }).click();
    await box.getByRole('button', { name: 'Set it and tell students' }).click();
    await expect(page.getByText('Set for departure. 6 students got an alert with their van.')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'set_vans', body: { p_date: '2026-12-09', p_time: 'd1', p_send: true, p_vans: [
      { van: 'v1', note: 'Shuttle van for society', students: ['t-d1-0', 't-d1-2', 't-d1-3', 't-d1-5'] },
      { van: 'v2', note: null, students: ['t-d1-1', 't-d1-4'] },
    ] } });
    await expect(card(page, '1st')).toContainText('2 vans');
    await expect(van(page, '101')).toContainText('Note: Shuttle van for society');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'picture-assign');

    // The same setup for a later departure: the vans are free again by then.
    await card(page, '4th').getByRole('button', { name: /^Assign Van/ }).click();
    await expect(panel.getByText('Nobody has picked this time yet')).toBeVisible();
    await page.goBack();
    await panel.getByRole('button', { name: 'Create New' }).click();
    await expect(panel.getByLabel('No of Vans')).toHaveValue('1');
    await panel.getByLabel('2 vans arranged', { exact: true }).check();
    await expect(panel.getByLabel('Vehicle of van 2')).toHaveValue('v2');
    await page.setViewportSize(PHONE);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'picture-assign-phone');
    await panel.getByRole('button', { name: 'Remove 2 vans arranged' }).click();
    await expect(panel.getByText('Save a setup to use it again.')).toBeVisible();
  });

  test('cancels a departure, and shows why something could not be saved', async ({ page }) => {
    const { calls, state } = await office(page);
    await page.goto('/admin/dashboard#departures/2026-12-09/d2');
    await page.getByRole('button', { name: 'Cancel this departure' }).click();
    await expect(page.getByRole('dialog')).toContainText('5 students will move to 3:05 PM for today and get an alert.');
    await page.getByRole('button', { name: 'Cancel it' }).click();
    await expect(page.getByText('5 students moved to 3:05 PM')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'cancel_departure', body: { p_date: '2026-12-09', p_time: 'd2', p_to: 'd3' } });
    await expect(card(page, '3rd').getByLabel('Summary')).toContainText('Total #7');
    state.problem = 'A student has just changed their time. Look at the list again.';
    await card(page, '3rd').getByRole('button', { name: /^Assign Van/ }).click();
    await page.getByLabel('Van for Wah Cantt').selectOption('v3');
    await expect(page.getByText(state.problem)).toBeVisible();
    // Put back, because it was not saved.
    await expect(page.getByLabel('Van for Wah Cantt')).toHaveValue('');
  });

  test('arrivals tomorrow, by area and stop', async ({ page }) => {
    await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard');
    await page.getByRole('button', { name: 'Arrivals', exact: true }).click();
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /8:30 AM/ }).click();
    await page.getByText('Stops and names').first().click();
    await page.getByLabel('Van for Qaiser Karyana').first().selectOption('v3');
    await expect(van(page, '303')).toContainText('6:40 AM Qaiser Karyana');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-arrival');
  });

  test('fills in last time’s vans, with a note, counts and pickup order', async ({ page }) => {
    const { calls } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#departures/2026-12-09');
    await expect(page.getByText('13 students going home.')).toBeVisible();
    await card(page, '2nd').getByRole('button', { name: /^Assign Van/ }).click();
    await expect(page.getByRole('list', { name: 'By university' })).toContainText('2:45 PM NUST2');
    await page.getByRole('button', { name: 'Same vans as last time' }).click();
    await expect(page.getByText('Vans of Tuesday 8 December filled in for 5 students. Check them, then send. 202 can’t go now.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Same vans as last time' })).toHaveCount(0);
    await expect(van(page, '303').getByRole('list', { name: 'Pickup order' }).getByRole('listitem')).toHaveText([/2:35 PM Air University3/, /2:45 PM NUST2/]);
    await expect(van(page, '303')).toContainText('3 male, 2 female');
    // Nothing was sent by itself.
    expect(calls.map((call) => call.name)).toEqual(['same_vans']);
    await van(page, '303').getByRole('button', { name: 'Add a note' }).click();
    await page.getByLabel('Every student in this van sees it').fill('Stand at gate 2');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(van(page, '303')).toContainText('Note: Stand at gate 2 (not sent yet)');
    await page.getByRole('button', { name: 'Send vans to students' }).click();
    await expect(page.getByText('Sent. Each student sees only their own van.')).toBeVisible();
    await expect(van(page, '303')).not.toContainText('not sent yet');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-note');
    await van(page, '303').getByRole('button', { name: 'Change the note' }).click();
    await page.getByLabel('Every student in this van sees it').fill('Stand at gate 3');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Send again' }).click();
    await expect(page.getByText('5 students got an alert with their van').last()).toBeVisible();
    // The office may choose another departure than the next one.
    await page.getByRole('button', { name: 'Cancel this departure' }).click();
    await page.getByLabel('Move the students to').selectOption('d4');
    await expect(page.getByRole('dialog')).toContainText('5 students will move to 5:40 PM');
  });

  test('a plan for exam days, made from Regular', async ({ page }) => {
    const { calls } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#settings');
    await page.getByRole('button', { name: 'Duplicate' }).click();
    await page.getByLabel('Name').fill('Exam');
    await page.getByRole('button', { name: 'Make the copy' }).click();
    await expect(page.getByRole('button', { name: 'Exam', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^2:35 PM/ })).toContainText('NUST 2:45 PM');
    await page.getByRole('button', { name: 'Choose its days' }).click();
    await page.getByLabel('First day').fill('2026-12-10');
    await shot(page, 'office-plan-days');
    await page.getByRole('button', { name: 'Save and tell students' }).click();
    await expect(page.getByText('Saved. 3 students got an alert to pick a time.')).toBeVisible();
    expect(calls.at(-1)!.body).toEqual({ p_from: '2026-12-10', p_to: '2026-12-10', p_plan: 'p1' });
    await expect(page.getByRole('list', { name: 'Days of Exam' })).toContainText('Thursday 10 Dec');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-plan');
    await page.goto('/admin/dashboard#departures/2026-12-10');
    await expect(page.getByText(/^Exam, .*3 students still have to pick a time\./)).toBeVisible();
    await page.goto('/admin/dashboard#departures/2026-12-09');
    await expect(page.getByText(/^Exam, /)).toHaveCount(0);
    await page.goto('/admin/dashboard#settings');
    await page.getByRole('button', { name: 'Exam', exact: true }).click();
    await page.getByRole('button', { name: 'Back to Regular' }).click();
    await expect(page.getByText('10 Dec is Regular again')).toBeVisible();
  });

  test('sectors, and a time for each university', async ({ page }) => {
    const { calls, state } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#settings');
    await page.getByRole('button', { name: 'Universities', exact: true }).click();
    await page.getByRole('button', { name: 'Add a sector' }).click();
    const box = page.getByRole('dialog');
    await box.getByLabel('Name').fill('E9');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.getByRole('alert')).toHaveText('Tick its universities.');
    await box.getByLabel('Air University').check();
    await box.getByLabel('Bahria University').check();
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('article', { name: 'Sector E9' })).toContainText('Air University, Bahria University');

    await page.getByRole('main').getByRole('button', { name: 'Departures', exact: true }).click();
    await page.getByRole('button', { name: 'Add a departure' }).click();
    await box.getByLabel('Leaves at').fill('16:30');
    await box.getByLabel(/can change until/).fill('11:00');
    await box.getByRole('button', { name: 'E9' }).click();
    await expect(box.getByLabel('Bahria University leaves at')).toHaveValue('16:30');
    await expect(box.getByLabel('NUST leaves at')).toHaveCount(0);
    await box.getByLabel('Bahria University leaves at').fill('16:40');
    // The ones that still had the usual time follow it.
    await box.getByLabel('Usual time').fill('16:20');
    await expect(box.getByLabel('Air University leaves at')).toHaveValue('16:20');
    await expect(box.getByLabel('Bahria University leaves at')).toHaveValue('16:40');
    await shot(page, 'office-gates');
    state.problem = 'It must close before the vans leave.';
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.getByRole('alert')).toHaveText(state.problem);
    state.problem = null;
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: /^4:20 PM/ })).toContainText('Air University 4:20 PM, Bahria University 4:40 PM');
    expect(calls.at(-1)).toEqual({ name: 'save_departure', body: { p_id: null, p_plan: null, p_leaves: '16:20', p_closes: '11:00', p_universities: [{ name: 'Air University', at: '16:20' }, { name: 'Bahria University', at: '16:40' }] } });
    // The list can be cut down to one sector; what is for everyone stays.
    await page.goto('/admin/dashboard#departures/2026-12-09');
    await page.getByLabel('Sector', { exact: true }).selectOption({ label: 'E9' });
    await expect(card(page, '4th')).toContainText('Bahria University4:40 PM00');
    await expect(card(page, '1st')).toBeVisible();
    // Only the votes of that sector, and each departure keeps its number.
    await expect(card(page, '2nd').getByLabel('Summary')).toContainText('Total #3');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-sector');
  });

  test('an owner starts from nothing: what to set up, and their own universities', async ({ page }) => {
    const { calls, state } = await office(page, { empty: true });
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard');
    const steps = page.getByRole('region', { name: 'First, set up your list' }).getByRole('listitem');
    await expect(steps).toHaveText([/Universities and sectors.*Not yet/, /Departure times.*Not yet/, /Arrival times and stops.*Not yet/, /Vans and drivers.*Not yet/]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-setup');
    await steps.nth(3).getByRole('button').click();
    await expect(page.getByText('No vans yet')).toBeVisible();
    await page.goBack();
    await steps.first().getByRole('button').click();
    const list = page.getByRole('list', { name: 'Universities' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await page.getByRole('button', { name: 'Add a university' }).click();
    const box = page.getByRole('dialog');
    await box.getByLabel(/^Name/).fill('Test University');
    state.problem = 'Write its monthly fee.';
    await box.getByRole('button', { name: 'Add it' }).click();
    await expect(box.getByRole('alert')).toHaveText(state.problem);
    state.problem = null;
    await box.getByLabel(/^Monthly fee/).fill('9000');
    await box.getByRole('button', { name: 'Add it' }).click();
    await expect(list).toContainText('Test University');
    expect(calls.at(-1)).toEqual({ name: 'add_university', body: { p_name: 'Test University', p_fee: 9000 } });
    // It can go in a sector at once; one that is off can't.
    await page.getByRole('button', { name: 'Take NUST off' }).click();
    await box.getByRole('button', { name: 'Take it off' }).click();
    await expect(list).toContainText('NUST (off the sign-up form)');
    await page.getByRole('button', { name: 'Add a sector' }).click();
    await expect(box.getByLabel('Test University')).toBeVisible();
    await expect(box.getByLabel('NUST')).toHaveCount(0);
    await box.getByRole('button', { name: 'Close' }).click();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-universities');
    await page.getByRole('button', { name: 'Put NUST back' }).click();
    await expect(list).not.toContainText('off the sign-up form');
  });

  test('an owner fills in an arrival: a pasted list, a copy for the next one, and the deadline', async ({ page }) => {
    const { calls, state } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#arrivals/2026-12-10');
    await page.getByRole('button', { name: 'Change the times and stops' }).click();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-arrivals');
    await page.getByRole('button', { name: 'Add an arrival' }).click();
    await page.getByLabel('Reaches the universities at').fill('11:20');
    await page.getByRole('button', { name: 'Paste a list of stops' }).click();
    const box = page.getByRole('dialog');
    await box.getByRole('button', { name: 'Read the list' }).click();
    await expect(box.getByRole('alert')).toContainText('No stops with a time found');
    await box.getByLabel(/^One stop on each line/).fill('Hassan Abdal\nTest stop one 9:25 AM\nTest stop two 9:28\n\nTaxila\n10:24 Test stop three');
    await box.getByRole('button', { name: 'Read the list' }).click();
    await expect(page.getByText('3 stops read. Check them, then save.')).toBeVisible();
    const taxila = page.getByRole('group', { name: 'Stops in Taxila' });
    await expect(taxila.getByLabel('Time at Test stop three')).toHaveValue('10:24');
    await taxila.getByRole('button', { name: 'Add a stop' }).click();
    await taxila.getByLabel('Stop', { exact: true }).last().fill('Test stop four');
    await taxila.getByLabel('Time at Test stop four').fill('10:30');
    await page.getByRole('button', { name: 'Remove Test stop two' }).click();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-arrival-edit');
    state.problem = 'Test stop four must be before the van reaches the universities.';
    await page.getByRole('button', { name: 'Save 3 stops' }).click();
    // What was typed is still there after a refusal.
    await expect(page.getByRole('alert').filter({ hasText: state.problem })).toBeVisible();
    await expect(taxila.getByLabel('Time at Test stop four')).toHaveValue('10:30');
    state.problem = null;
    await page.getByRole('button', { name: 'Save 3 stops' }).click();
    await expect(page.getByRole('button', { name: /^11:20 AM/ })).toContainText('3 stops');
    expect(calls.at(-1)).toEqual({ name: 'save_arrival', body: { p_id: null, p_time: '11:20', p_stops: [
      { id: null, name: 'Test stop one', area: 'Hassan Abdal', at: '09:25' },
      { id: null, name: 'Test stop three', area: 'Taxila', at: '10:24' },
      { id: null, name: 'Test stop four', area: 'Taxila', at: '10:30' },
    ] } });

    await page.getByRole('button', { name: 'Add an arrival' }).click();
    await page.getByLabel('Reaches the universities at').fill('13:20');
    await page.getByLabel(/^Start with the stops of/).selectOption({ label: '11:20 AM arrival, 3 stops' });
    await expect(page.getByLabel('Time at Test stop three')).toHaveValue('12:24');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: /^11:20 AM/ }).click();
    await page.getByRole('button', { name: 'Remove this arrival' }).click();
    await box.getByRole('button', { name: 'Remove it' }).click();
    await expect(page.getByRole('button', { name: /^11:20 AM/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Change', exact: true }).last().click();
    await box.getByLabel('The day before, until').fill('18:00');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Students can change until 6:00 PM the day before.').first()).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'set_arrival_cutoff', body: { p_time: '18:00' } });
  });

  test('vans', async ({ page }) => {
    await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#settings');
    await page.getByRole('button', { name: 'Vans', exact: true }).click();
    await van(page, '202').getByRole('button', { name: 'Change' }).click();
    await page.getByLabel('This van is running').uncheck();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(van(page, '202')).toContainText('Not running');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-vans');
    await page.goto('/admin/dashboard#departures/2026-12-09/d1');
    await expect(page.getByLabel('Van for Wah Cantt').locator('option[value=v2]')).toBeDisabled();
  });

  test('payments: checks what students sent, once', async ({ page }) => {
    const errors = trackErrors(page);
    const { calls, state } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard');
    await page.getByRole('button', { name: /^Payments.*3 to check/ }).click();
    const card = (name: string) => page.getByRole('article', { name: `Payment from ${name}` });
    await expect(card('Payer B')).toContainText('November, paid 8 December');
    await expect(card('Payer B')).toContainText('The same picture was already sent: Payer D, December.');
    await expect(card('Payer B')).toContainText('Their fee is PKR 14,000.');
    // A month that is already paid can only be sent back.
    await expect(card('Payer D')).toContainText('December is already paid.');
    await expect(card('Payer D').getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'office-pay-check');

    state.problem = 'This bank number is already used: Payer A, October. It can’t be counted twice.';
    await card('Payer B').getByLabel('Bank number').fill('FT-1234');
    await card('Payer B').getByRole('button', { name: 'Accept' }).click();
    await expect(card('Payer B').getByRole('alert')).toContainText('already used: Payer A');
    await expect(card('Payer B').getByLabel('Bank number')).toHaveValue('FT-1234');
    state.problem = null;
    await card('Payer B').getByRole('button', { name: 'Accept' }).click();
    await expect(card('Payer B')).toHaveCount(0);
    expect(calls.at(-1)).toEqual({ name: 'check_payment', body: { p_id: 'r1', p_ok: true, p_amount: 13500, p_paid_to: null, p_number: 'FT-1234' } });

    await card('Payer D').getByRole('button', { name: 'Send back' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'This was already counted' }).click();
    await expect(card('Payer D')).toHaveCount(0);
    expect(calls.at(-1)).toEqual({ name: 'check_payment', body: { p_id: 'r3', p_ok: false, p_note: 'This was already counted' } });

    // The office knows who really took it.
    await card('Payer C').getByLabel('Given to').fill('Waleed');
    await card('Payer C').getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByText('All payments are checked')).toBeVisible();
    await page.getByRole('button', { name: 'Cash', exact: true }).click();
    await expect(page.getByText('Cash not handed in yet: PKR 28,000')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Waleed' })).toContainText('PKR 28,000 from 2 payments');
    await page.getByRole('button', { name: 'Waleed handed it in' }).click();
    await shot(page, 'office-pay-cash');
    await page.getByRole('dialog').getByRole('button', { name: 'Yes, all of it' }).click();
    await expect(page.getByText('Nobody holds any cash')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'hand_in_cash', body: { p_ids: ['c1', 'cr2'] } });
    expect(errors.filter((error) => !/400/.test(error))).toEqual([]);
  });

  test('payments: who hasn’t paid, a payment by hand, and an own fee', async ({ page }) => {
    const { calls, state } = await office(page);
    await page.setViewportSize(PHONE);
    await page.goto('/admin/dashboard#payments/unpaid');
    // B sent one of the two months, so one is left. C only waits for the office.
    await expect(page.getByText('2 students, PKR 28,000')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Payer/ })).toHaveText([/Payer A.*Had to pay by 4 December.*PKR 14,000/, /Payer B.*Had to pay by 8 December.*PKR 14,000/]);
    await shot(page, 'office-pay-unpaid');
    await page.getByRole('button', { name: 'Remind them all' }).click();
    await expect(page.getByText('2 students will get a reminder in the app.')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'remind_fees', body: { p_students: ['m1', 'm2'] } });

    await page.getByRole('button', { name: /^Payer A/ }).click();
    const box = page.getByRole('dialog');
    await expect(box).toContainText('Cash to Hammad, 2 November');
    await expect(box.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/923000000009/);
    await shot(page, 'office-pay-person');
    await box.getByRole('button', { name: 'Record a payment' }).click();
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.getByRole('alert')).toContainText('Choose where the money went.');
    await box.getByLabel('Where did the money go?').selectOption('Cash to someone else');
    await box.getByLabel('Who took the cash?').fill('Office desk');
    await box.getByLabel('Amount, PKR').fill('9,000');
    await shot(page, 'office-pay-record');
    state.problem = 'Payer A is already paid for December.';
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.getByRole('alert')).toContainText('already paid for December');
    await expect(box.getByLabel('Amount, PKR')).toHaveValue('9,000');
    state.problem = null;
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Payer A is marked as paid for December.')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'record_payment', body: { p_student: 'm1', p_month: '2026-12-01', p_amount: 9000, p_paid_to: 'Office desk', p_paid_on: '2026-12-09', p_number: null } });

    await page.getByRole('button', { name: 'Everyone', exact: true }).click();
    await page.getByLabel('Find a student').fill('payer d');
    await page.getByRole('button', { name: /^Payer D/ }).click();
    await box.getByRole('button', { name: 'Change' }).click();
    await box.getByLabel('PKR a month').fill('12500');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Payer D pays PKR 12,500 a month.')).toBeVisible();
    await page.getByRole('button', { name: /^Payer D/ }).click();
    await expect(box).toContainText('Own monthly feePKR 12,500');
    await box.getByRole('button', { name: 'Remove the payment for November' }).click();
    await box.getByRole('button', { name: 'Remove it' }).click();
    await expect(page.getByText('The payment is removed.')).toBeVisible();
    expect(calls.at(-1)).toEqual({ name: 'remove_payment', body: { p_id: 'f1' } });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('accounts staff see payments and students, operations no payments, and before the database update only students', async ({ page }) => {
    await office(page, { role: 'operations' });
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('button', { name: 'Dispatcher View', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Payments/ })).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await office(page, { role: 'accounts' });
    await page.reload();
    await expect(page.getByRole('button', { name: /^Payments/ }).first()).toBeVisible();
    // A useless answer must not take the whole office down.
    await page.route('**/rest/v1/rpc/office_payments', (route) => route.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } }));
    await page.reload();
    await page.getByRole('button', { name: /^Payments/ }).first().click();
    await expect(page.getByText('Could not load the payments.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^New students/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dispatcher View', exact: true })).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await office(page, { missing: true });
    await page.reload();
    await expect(page.getByText('Departures and vans show up here after the next database update.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Payments/ })).toHaveCount(0);
    await page.getByRole('button', { name: /^New students/ }).first().click();
    await expect(page.getByRole('heading', { name: 'New students', level: 1 })).toBeVisible();
  });
});
