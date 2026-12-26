// Sends Nexus sign-in codes from the Google account that owns this script.
// It sends two things only: a sign-in code, and contact form messages to the owner's own inbox.
// Project Settings > Script Properties:
//   KEY         the same value as MAIL_RELAY_KEY on the server
//   CONTACT_TO  the address that receives messages from the website's contact form

function doPost(e) {
  try {
    const m = JSON.parse(e.postData.contents);
    const settings = PropertiesService.getScriptProperties(), key = settings.getProperty('KEY');
    if (!key || m.key !== key) return reply({ ok: false, error: 'key' });
    if (m.contact) return contact(m.contact, settings.getProperty('CONTACT_TO'));
    if (!/^\d{6}$/.test(m.code) || !/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(m.to)) return reply({ ok: false, error: 'input' });
    MailApp.sendEmail({
      to: m.to,
      name: 'Nexus Terminal',
      subject: m.code + ' is your Nexus sign-in code',
      body: 'Your Nexus Terminal sign-in code is ' + m.code + '\n\nIt works once and expires in 10 minutes.\nIf you did not ask for it, ignore this email.',
      htmlBody: page(m.code),
    });
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'send' });
  }
}

function contact(c, to) {
  const name = String(c.name || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const email = String(c.email || ''), message = String(c.message || '').slice(0, 3000);
  if (!to) return reply({ ok: false, error: 'CONTACT_TO is not set' });
  if (!name || !message || !/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(email)) return reply({ ok: false, error: 'input' });
  // Plain text, so nothing a visitor types can act as code or a disguised link. Reply answers them.
  MailApp.sendEmail({
    to: to,
    replyTo: email,
    name: 'Nexus Terminal contact form',
    subject: 'New message from ' + name,
    body: message + '\n\n--\nFrom: ' + name + '\nEmail: ' + email + '\nSent from the contact form. The address has not been verified.',
  });
  return reply({ ok: true });
}

// The artwork is a table of coloured cells, so the email has no pictures to block, host or attach.
// Gmail cuts off messages over 102 KB; this one is about 50.
const FACE = {
  0: '.####.|##..##|##..##|##..##|##..##|##..##|##..##|##..##|.####.', 1: '..##..|.###..|####..|..##..|..##..|..##..|..##..|..##..|######',
  2: '.####.|##..##|....##|....##|...##.|..##..|.##...|##....|######', 3: '.####.|##..##|....##|....##|..###.|....##|....##|##..##|.####.',
  4: '...##.|..###.|.####.|##.##.|##.##.|######|...##.|...##.|...##.', 5: '######|##....|##....|#####.|....##|....##|....##|##..##|.####.',
  6: '.####.|##..##|##....|##....|#####.|##..##|##..##|##..##|.####.', 7: '######|....##|....##|...##.|...##.|..##..|..##..|.##...|.##...',
  8: '.####.|##..##|##..##|##..##|.####.|##..##|##..##|##..##|.####.', 9: '.####.|##..##|##..##|##..##|.#####|....##|....##|##..##|.####.',
};
const INK = ['#0f2019', '#14312a', '#1a463c', '#1b2f52', '#2a2766', '#3a2f86', '#5142ad', '#6b5acb', '#8b7ce6', '#b9adff'];

function art(code) {
  const cols = 54, rows = 31, left = 4, top = 11, cell = {};
  const each = function (fn) {
    code.split('').forEach(function (d, n) {
      const f = FACE[d].split('|');
      const ink = function (x, y) { return f[y] !== undefined && f[y][x] === '#'; };
      fn(function (x, y, value) { cell[(left + n * 8 + x) + ',' + (top + y)] = value; }, ink, d);
    });
  };
  // Each numeral, back to front: a dark outline, a gold side going down and right, then the face.
  each(function (set, ink) {
    for (let y = -1; y <= 11; y++) for (let x = -1; x <= 8; x++) {
      let near = false;
      for (let a = -2; a <= 1; a++) for (let b = -2; b <= 1; b++) near = near || ink(x + a, y + b);
      if (near) set(x, y, 'edge');
    }
  });
  each(function (set, ink) {
    for (let y = 0; y <= 9; y++) for (let x = 0; x <= 6; x++) {
      // Gold stays out of enclosed holes (0, 4, 6, 8, 9), where it would blur the shape.
      let l = false, r = false, u = false, b = false;
      for (let k = 0; k < 9; k++) { l = l || (k < x && ink(k, y)); r = r || (k > x && ink(k, y)); u = u || (k < y && ink(x, k)); b = b || (k > y && ink(x, k)); }
      if (ink(x - 1, y - 1) && !(l && r && u && b)) set(x, y, 'side');
    }
  });
  each(function (set, ink, d) {
    for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) if (ink(x, y)) set(x, y, d);
  });

  // A volatility surface with a random shape, drawn as height bands.
  const r = function (a, b) { return a + Math.random() * (b - a); };
  const mid = r(0.35, 0.65), tilt = r(-0.25, 0.25), p = r(0, 6.3), q = r(0, 6.3), f = r(7, 11), g = r(6, 9);
  const height = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const u = x / (cols - 1), v = y / (rows - 1), smile = Math.pow((u - mid) * 2, 2);
    const h = smile * (0.7 - v * 0.4) + tilt * u + 0.34 * Math.sin(u * f + v * 3 + p) + 0.3 * Math.cos(v * g - u * 4 + q);
    height.push(h);
  }
  // Bands by area, thinner towards the peaks, so every landscape shows the whole range of colour.
  const sorted = height.slice().sort(function (a, b) { return a - b; });
  const cuts = INK.map(function (_, i) { return sorted[Math.floor(Math.pow(i / INK.length, 0.85) * sorted.length)]; });
  const band = function (h) { let i = INK.length - 1; while (i > 0 && h < cuts[i]) i--; return INK[i]; };
  let html = '';
  for (let y = 0; y < rows; y++) {
    html += '<tr height="11">';
    for (let x = 0; x < cols; x++) {
      const c = cell[x + ',' + y];
      if (c === 'edge') html += '<td bgcolor="#07100c"></td>';
      else if (c === 'side') html += '<td bgcolor="#c78f2f"></td>';
      else if (c) html += '<td bgcolor="#f6f0de">' + c + '</td>';
      else html += '<td bgcolor="' + band(height[y * cols + x]) + '"></td>';
    }
    html += '</tr>';
  }
  return '<table role="presentation" aria-hidden="true" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#07100c" ' +
    'style="table-layout:fixed;background:#07100c;font-family:Consolas,Menlo,monospace;font-size:8px;line-height:11px;color:#a08a55;text-align:center">' + html + '</table>';
}

function page(code) {
  const sans = 'font-family:Helvetica,Arial,sans-serif;', mono = 'font-family:Consolas,Menlo,monospace;', serif = "font-family:'Bodoni MT',Didot,Georgia,serif;";
  return '<div style="display:none;max-height:0;overflow:hidden">It works once and expires in 10 minutes.' + '&nbsp;&zwnj;'.repeat(60) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:12px 0">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0d1a15" style="max-width:600px;background:#0d1a15;border:1px solid #2a4137">' +
    '<tr><td align="center" style="padding:30px 20px 24px;' + serif + 'font-size:46px;line-height:1;letter-spacing:10px;color:#ebe5d3"><span style="padding-left:10px">NEXUS</span>' +
    '<div style="padding:12px 0 0 13px;font-size:18px;line-height:1;letter-spacing:13px;color:#ddb05a">TERMINAL</div></td></tr>' +
    '<tr><td style="padding:0">' + art(code) + '</td></tr>' +
    '<tr><td align="center" style="padding:30px 24px 8px;' + sans + 'font-size:15px;line-height:1.5;color:#c3c8b9">Your sign-in code</td></tr>' +
    '<tr><td align="center" style="padding:0 16px 12px;' + mono + 'font-size:36px;line-height:1.2;letter-spacing:6px;color:#bbaeff"><span style="padding-left:6px">' + code + '</span></td></tr>' +
    '<tr><td align="center" style="padding:0 24px 30px;' + sans + 'font-size:14px;line-height:1.6;color:#9eab9f">The landscape above was drawn for this code only. No two are alike.</td></tr>' +
    '<tr><td align="center" style="padding:18px 28px 22px;border-top:1px solid #2a4137;' + sans + 'font-size:13px;line-height:1.6;color:#9eab9f">It works once and expires in 10 minutes. Never share it with anyone.<br>If you did not ask for it, ignore this email.</td></tr>' +
    '</table></td></tr></table>';
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
