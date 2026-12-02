/* AmeriDex: Book a 15-Minute Project Call.
   BOOKING is the only place to change days, hours, slot length,
   how many weeks ahead a visitor can request, lead time, holidays,
   and the form endpoint. Swap formEndpoint if the Formspree form changes. */
var BOOKING = {
  /* Formspree form ID mnpdedwy. This form emails sales@ameridex.com. */
  formEndpoint: 'https://formspree.io/f/mnpdedwy',
  thankYouPage: 'thanks-call.html',
  formType: 'AmeriDex 15-Minute Project Call',
  subjectPrefix: 'AmeriDex 15-Minute Project Call',
  timezone: 'America/New_York',
  /* Monday is 1 and Friday is 5. Sunday is 0. Weekends stay visible and disabled. */
  weekdayIndexes: [1, 2, 3, 4, 5],
  dayStartHour: 10,
  /* 3:00 PM is exclusive, so the last 15 minute slot starts at 2:45 PM. */
  dayEndHour: 15,
  slotMinutes: 15,
  /* 3 weeks is 21 days, including today in Eastern Time. */
  weeksAhead: 3,
  leadTimeMinutes: 120,
  skipFederalHolidays: true
};

var ameridexBooking = (function () {
  'use strict';

  function cleanText(value) {
    return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  }

  function cleanSpaces(value) {
    return String(value == null ? '' : value).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function addDays(year, month, day, delta) {
    var utc = new Date(Date.UTC(year, month - 1, day + delta));
    return {
      year: utc.getUTCFullYear(),
      month: utc.getUTCMonth() + 1,
      day: utc.getUTCDate()
    };
  }

  function weekdayNumber(year, month, day) {
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  }

  function dateKey(year, month, day) {
    return year + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
  }

  function nthWeekdayOfMonth(year, month, weekday, n) {
    var firstDow = weekdayNumber(year, month, 1);
    var day = 1 + ((weekday - firstDow + 7) % 7) + (n - 1) * 7;
    return { year: year, month: month, day: day };
  }

  function lastWeekdayOfMonth(year, month, weekday) {
    var nextMonth = month === 12 ? 1 : month + 1;
    var nextYear = month === 12 ? year + 1 : year;
    var last = addDays(nextYear, nextMonth, 1, -1);
    var dow = weekdayNumber(last.year, last.month, last.day);
    var back = (dow - weekday + 7) % 7;
    return addDays(last.year, last.month, last.day, -back);
  }

  function observedHoliday(year, month, day) {
    var dow = weekdayNumber(year, month, day);
    if (dow === 0) return addDays(year, month, day, 1);
    if (dow === 6) return addDays(year, month, day, -1);
    return { year: year, month: month, day: day };
  }

  function federalHolidaysInYear(year) {
    return [
      observedHoliday(year, 1, 1),
      nthWeekdayOfMonth(year, 1, 1, 3),
      nthWeekdayOfMonth(year, 2, 1, 3),
      lastWeekdayOfMonth(year, 5, 1),
      observedHoliday(year, 6, 19),
      observedHoliday(year, 7, 4),
      nthWeekdayOfMonth(year, 9, 1, 1),
      nthWeekdayOfMonth(year, 10, 1, 2),
      observedHoliday(year, 11, 11),
      nthWeekdayOfMonth(year, 11, 4, 4),
      observedHoliday(year, 12, 25)
    ];
  }

  function holidaySet(years) {
    var set = {};
    years.forEach(function (year) {
      federalHolidaysInYear(year).forEach(function (part) {
        set[dateKey(part.year, part.month, part.day)] = true;
      });
    });
    return set;
  }

  function zoneParts(date, timeZone) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23'
    });
    var map = { year: '1970', month: '01', day: '01', hour: '00', minute: '00', second: '00' };
    fmt.formatToParts(date).forEach(function (part) {
      if (part.type !== 'literal') map[part.type] = part.value;
    });
    var hour = Number(map.hour);
    var year = Number(map.year);
    var month = Number(map.month);
    var day = Number(map.day);
    if (hour === 24) {
      hour = 0;
      var bumped = addDays(year, month, day, 1);
      year = bumped.year;
      month = bumped.month;
      day = bumped.day;
    }
    return {
      year: year,
      month: month,
      day: day,
      hour: hour,
      minute: Number(map.minute),
      second: Number(map.second)
    };
  }

  function zoneOffsetMs(date, timeZone) {
    var parts = zoneParts(date, timeZone);
    var asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return asUtc - date.getTime();
  }

  function wallTimeToDate(year, month, day, hour, minute, timeZone) {
    var guess = Date.UTC(year, month - 1, day, hour, minute, 0);
    var offset = zoneOffsetMs(new Date(guess), timeZone);
    var utc = guess - offset;
    var offset2 = zoneOffsetMs(new Date(utc), timeZone);
    if (offset2 !== offset) utc = guess - offset2;
    return new Date(utc);
  }

  function formatClock(date, timeZone) {
    return cleanSpaces(new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date));
  }

  function shortZone(date, timeZone) {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      timeZoneName: 'short'
    }).formatToParts(date);
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i].type === 'timeZoneName') return cleanSpaces(parts[i].value);
    }
    return '';
  }

  function longDate(year, month, day) {
    return cleanSpaces(new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(Date.UTC(year, month - 1, day, 12, 0, 0))));
  }

  function monthLabel(year, month) {
    return cleanSpaces(new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric'
    }).format(new Date(Date.UTC(year, month - 1, 1, 12, 0, 0))));
  }

  function clocksDiffer(date, zoneA, zoneB) {
    var a = zoneParts(date, zoneA);
    var b = zoneParts(date, zoneB);
    return a.hour !== b.hour || a.minute !== b.minute;
  }

  function subjectFor(when) {
    return BOOKING.subjectPrefix + ': ' + cleanText(when);
  }

  function buildSchedule(now, visitorTimeZone) {
    var tz = BOOKING.timezone;
    var visitor = visitorTimeZone || tz;
    var today = zoneParts(now, tz);
    var total = BOOKING.weeksAhead * 7;
    var offered = [];
    var i;
    for (i = 0; i < total; i++) offered.push(addDays(today.year, today.month, today.day, i));

    var first = offered[0];
    var last = offered[offered.length - 1];
    var firstDow = weekdayNumber(first.year, first.month, first.day);
    var lead = firstDow === 0 ? 6 : firstDow - 1;
    var lastDow = weekdayNumber(last.year, last.month, last.day);
    var tail = lastDow === 0 ? 0 : 7 - lastDow;
    var earliest = now.getTime() + BOOKING.leadTimeMinutes * 60 * 1000;
    var noonToday = wallTimeToDate(today.year, today.month, today.day, 12, 0, tz);
    var later = addDays(today.year, today.month, today.day, Math.max(0, total - 1));
    var noonLater = wallTimeToDate(later.year, later.month, later.day, 12, 0, tz);
    var showLocal = visitor !== tz && (clocksDiffer(noonToday, tz, visitor) || clocksDiffer(noonLater, tz, visitor));
    var holidays = BOOKING.skipFederalHolidays
      ? holidaySet([today.year - 1, today.year, today.year + 1, last.year])
      : {};

    function makeSlots(year, month, day) {
      var slots = [];
      var startMin = BOOKING.dayStartHour * 60;
      var endMin = BOOKING.dayEndHour * 60;
      var minute;
      for (minute = startMin; minute < endMin; minute += BOOKING.slotMinutes) {
        var instant = wallTimeToDate(year, month, day, Math.floor(minute / 60), minute % 60, tz);
        if (instant.getTime() < earliest) continue;
        var clock = formatClock(instant, tz);
        var local = '';
        if (showLocal && clocksDiffer(instant, tz, visitor)) {
          var localClock = formatClock(instant, visitor);
          var zoneName = shortZone(instant, visitor);
          local = zoneName ? localClock + ' ' + zoneName : localClock;
        }
        slots.push({
          ms: instant.getTime(),
          iso: instant.toISOString(),
          etLabel: clock + ' ET',
          localLabel: local,
          summary: longDate(year, month, day) + ' at ' + clock + ' ET'
        });
      }
      return slots;
    }

    function makeCell(part, scope) {
      var dow = weekdayNumber(part.year, part.month, part.day);
      var weekend = BOOKING.weekdayIndexes.indexOf(dow) === -1;
      var key = dateKey(part.year, part.month, part.day);
      var holiday = !!holidays[key];
      var longLabel = longDate(part.year, part.month, part.day);
      var slots = (!weekend && !holiday && scope === 'in') ? makeSlots(part.year, part.month, part.day) : [];
      var enabled = scope === 'in' && !weekend && !holiday && slots.length > 0;
      var reason = '';
      var label = longLabel;
      if (!enabled) {
        if (scope === 'before') {
          reason = 'This date has passed';
          label += ', past date';
        } else if (scope === 'after') {
          reason = 'Outside this scheduling window';
          label += ', outside this window';
        } else if (weekend) {
          reason = 'Weekends are not open for calls';
          label += ', weekend';
        } else if (holiday) {
          reason = 'U.S. federal holidays are not open for calls';
          label += ', U.S. federal holiday';
        } else {
          reason = 'No times left on this date';
          label += ', no times left';
        }
      }
      return {
        key: key,
        year: part.year,
        month: part.month,
        day: part.day,
        dow: dow,
        weekend: weekend,
        holiday: holiday,
        enabled: enabled,
        isToday: scope === 'in' && part.year === today.year && part.month === today.month && part.day === today.day,
        inWindow: scope === 'in',
        longLabel: longLabel,
        label: label,
        reason: reason,
        slots: slots
      };
    }

    var cells = [];
    var n;
    for (n = lead; n > 0; n--) cells.push(makeCell(addDays(first.year, first.month, first.day, -n), 'before'));
    offered.forEach(function (part) { cells.push(makeCell(part, 'in')); });
    for (n = 1; n <= tail; n++) cells.push(makeCell(addDays(last.year, last.month, last.day, n), 'after'));

    var byKey = {};
    cells.forEach(function (cell) { byKey[cell.key] = cell; });

    var rangeLabel = monthLabel(first.year, first.month);
    var endLabel = monthLabel(last.year, last.month);
    if (endLabel !== rangeLabel) rangeLabel = rangeLabel + ' to ' + endLabel;

    return {
      rangeLabel: rangeLabel,
      showLocal: showLocal,
      cells: cells,
      byKey: byKey
    };
  }

  return {
    buildSchedule: buildSchedule,
    subjectFor: subjectFor,
    cleanText: cleanText,
    federalHolidaysInYear: federalHolidaysInYear,
    dateKey: dateKey
  };
})();

(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  var form = document.getElementById('book-form');
  var datesEl = document.getElementById('book-dates');
  var slotsEl = document.getElementById('book-slots');
  var summaryEl = document.getElementById('book-summary');
  var rangeEl = document.getElementById('book-range');
  var localNote = document.getElementById('book-local-note');
  var datetimeInput = document.getElementById('date-and-time');
  var errorEl = document.getElementById('book-error');
  if (!form || !datesEl || !slotsEl || !summaryEl || !datetimeInput) return;

  var nameInput = document.getElementById('book-name');
  var subjectInput = form.querySelector('[name="_subject"]');
  var nextInput = form.querySelector('[name="_next"]');
  var typeInput = form.querySelector('[name="form_type"]');
  var submitBtn = form.querySelector('button[type="submit"]');
  var submitLabel = submitBtn ? submitBtn.textContent : 'Request This Time';
  var selectedKey = '';
  var selectedMs = 0;
  var schedule = null;

  function visitorZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || BOOKING.timezone;
    } catch (err) {
      return BOOKING.timezone;
    }
  }

  function setRoving(buttons, current) {
    Array.prototype.forEach.call(buttons, function (btn) {
      btn.tabIndex = btn === current ? 0 : -1;
    });
  }

  function enabledButtons(root) {
    return Array.prototype.filter.call(root.querySelectorAll('button'), function (btn) {
      return !btn.disabled;
    });
  }

  function columnCount(el) {
    var cols = window.getComputedStyle(el).gridTemplateColumns;
    if (!cols || cols === 'none') return 1;
    var parts = cols.split(' ').filter(function (part) { return part && part !== '/'; });
    return parts.length || 1;
  }

  function hideError() {
    if (errorEl) errorEl.hidden = true;
  }

  function showError() {
    if (errorEl) {
      errorEl.hidden = false;
      if (errorEl.focus) {
        errorEl.setAttribute('tabindex', '-1');
        errorEl.focus();
      }
    }
  }

  function thankYouUrl(when) {
    var nextUrl = new URL(BOOKING.thankYouPage, window.location.href);
    nextUrl.hash = '';
    nextUrl.search = '';
    if (when) nextUrl.searchParams.set('when', when);
    return nextUrl.href;
  }

  function paintDates() {
    datesEl.innerHTML = '';
    var week = null;
    schedule.cells.forEach(function (cell, index) {
      if (index % 7 === 0) {
        week = document.createElement('div');
        week.className = 'book-cal__week';
        datesEl.appendChild(week);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'book-day';
      btn.dataset.key = cell.key;
      btn.setAttribute('aria-pressed', cell.key === selectedKey ? 'true' : 'false');
      btn.setAttribute('aria-label', cell.label);
      btn.tabIndex = -1;
      if (cell.isToday) btn.classList.add('book-day--today');
      if (cell.weekend) btn.classList.add('book-day--weekend');
      if (cell.holiday) btn.classList.add('book-day--holiday');
      if (!cell.enabled) {
        btn.disabled = true;
        if (cell.reason) btn.title = cell.reason;
      }
      var num = document.createElement('span');
      num.className = 'book-day__num';
      num.textContent = String(cell.day);
      btn.appendChild(num);
      if (cell.isToday) {
        var tag = document.createElement('span');
        tag.className = 'book-day__tag';
        tag.textContent = 'Today';
        btn.appendChild(tag);
      }
      week.appendChild(btn);
    });
    var first = enabledButtons(datesEl)[0];
    if (selectedKey) {
      var current = datesEl.querySelector('[data-key="' + selectedKey + '"]');
      if (current && !current.disabled) first = current;
    }
    if (first) setRoving(datesEl.querySelectorAll('button'), first);
  }

  function paintSlots(key) {
    slotsEl.innerHTML = '';
    var cell = key ? schedule.byKey[key] : null;
    if (!cell || !cell.slots.length) {
      var empty = document.createElement('p');
      empty.className = 'book-empty';
      empty.textContent = cell && cell.inWindow && !cell.weekend && !cell.holiday
        ? 'No times remain on this date. Choose another weekday.'
        : 'Select a date to see times.';
      slotsEl.appendChild(empty);
      return;
    }
    cell.slots.forEach(function (slot) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'book-slot';
      btn.dataset.ms = String(slot.ms);
      btn.setAttribute('aria-pressed', slot.ms === selectedMs ? 'true' : 'false');
      btn.tabIndex = -1;
      var aria = slot.etLabel;
      if (slot.localLabel) aria += ', ' + slot.localLabel;
      btn.setAttribute('aria-label', aria);
      var et = document.createElement('span');
      et.className = 'book-slot__et';
      et.textContent = slot.etLabel;
      btn.appendChild(et);
      if (slot.localLabel) {
        var local = document.createElement('span');
        local.className = 'book-slot__local';
        local.textContent = slot.localLabel;
        btn.appendChild(local);
      }
      slotsEl.appendChild(btn);
    });
    var buttons = slotsEl.querySelectorAll('button');
    var current = slotsEl.querySelector('[aria-pressed="true"]') || buttons[0];
    if (current) setRoving(buttons, current);
  }

  function clearChosenTime() {
    selectedMs = 0;
    datetimeInput.value = '';
    datetimeInput.classList.remove('is-set');
    datetimeInput.setCustomValidity('');
    summaryEl.classList.remove('is-set');
  }

  function selectDate(key) {
    var cell = schedule.byKey[key];
    if (!cell || !cell.enabled) return;
    if (selectedKey !== key) clearChosenTime();
    selectedKey = key;
    Array.prototype.forEach.call(datesEl.querySelectorAll('button'), function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.key === key ? 'true' : 'false');
    });
    paintSlots(key);
    if (!selectedMs) {
      summaryEl.textContent = cell.longLabel + '. Choose a time.';
      summaryEl.classList.remove('is-set');
    }
  }

  function selectSlot(ms) {
    var cell = schedule.byKey[selectedKey];
    if (!cell) return;
    var slot = null;
    var i;
    for (i = 0; i < cell.slots.length; i++) {
      if (cell.slots[i].ms === ms) { slot = cell.slots[i]; break; }
    }
    if (!slot) return;
    selectedMs = slot.ms;
    datetimeInput.value = slot.summary;
    datetimeInput.classList.add('is-set');
    datetimeInput.setCustomValidity('');
    summaryEl.textContent = slot.summary + '. This time is a request, and AmeriDex will confirm by email.';
    summaryEl.classList.add('is-set');
    Array.prototype.forEach.call(slotsEl.querySelectorAll('button'), function (btn) {
      btn.setAttribute('aria-pressed', Number(btn.dataset.ms) === slot.ms ? 'true' : 'false');
    });
  }

  function stepEnabled(buttons, start, delta) {
    var step = Math.abs(delta) >= 7 ? Math.abs(delta) : 1;
    var sign = delta > 0 ? 1 : -1;
    var i = start + delta;
    while (i >= 0 && i < buttons.length) {
      if (!buttons[i].disabled) return buttons[i];
      i += sign * step;
    }
    return null;
  }

  function wireKeys(root, getDelta) {
    root.addEventListener('keydown', function (e) {
      var btn = e.target;
      if (!btn || btn.tagName !== 'BUTTON') return;
      var buttons = Array.prototype.slice.call(root.querySelectorAll('button'));
      var index = buttons.indexOf(btn);
      if (index < 0) return;
      var delta = getDelta(e.key, root);
      if (delta == null) return;
      var next = null;
      if (delta === 'home') {
        var enabled = enabledButtons(root);
        next = enabled.length ? enabled[0] : null;
      } else if (delta === 'end') {
        var enabledEnd = enabledButtons(root);
        next = enabledEnd.length ? enabledEnd[enabledEnd.length - 1] : null;
      } else {
        next = stepEnabled(buttons, index, delta);
      }
      if (!next) return;
      e.preventDefault();
      setRoving(buttons, next);
      next.focus();
    });
  }

  function resetSubmit() {
    if (!submitBtn) return;
    submitBtn.disabled = false;
    submitBtn.textContent = submitLabel;
  }

  function boot(now) {
    schedule = ameridexBooking.buildSchedule(now || new Date(), visitorZone());
    if (rangeEl) rangeEl.textContent = schedule.rangeLabel;
    if (localNote) localNote.hidden = !schedule.showLocal;
    if (typeInput) typeInput.value = BOOKING.formType;
    form.action = BOOKING.formEndpoint;
    paintDates();
    paintSlots(selectedKey);
  }

  try {
    boot(new Date());
  } catch (err) {
    summaryEl.textContent = 'The calendar could not load in this browser. Call 800-217-9206 or email sales@ameridex.com.';
    return;
  }
  if (!datetimeInput.value) datetimeInput.setCustomValidity('Choose a date and a time.');

  datesEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button') : null;
    if (!btn || btn.disabled) return;
    selectDate(btn.dataset.key);
    setRoving(datesEl.querySelectorAll('button'), btn);
  });

  slotsEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    selectSlot(Number(btn.dataset.ms));
    setRoving(slotsEl.querySelectorAll('button'), btn);
  });

  wireKeys(datesEl, function (key) {
    if (key === 'ArrowRight') return 1;
    if (key === 'ArrowLeft') return -1;
    if (key === 'ArrowDown') return 7;
    if (key === 'ArrowUp') return -7;
    if (key === 'Home') return 'home';
    if (key === 'End') return 'end';
    return null;
  });

  wireKeys(slotsEl, function (key, root) {
    var cols = columnCount(root);
    if (key === 'ArrowRight') return 1;
    if (key === 'ArrowLeft') return -1;
    if (key === 'ArrowDown') return cols;
    if (key === 'ArrowUp') return -cols;
    if (key === 'Home') return 'home';
    if (key === 'End') return 'end';
    return null;
  });

  datetimeInput.addEventListener('invalid', function () {
    if (!datetimeInput.value) datetimeInput.setCustomValidity('Choose a date and a time.');
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError();
    var earliest = Date.now() + BOOKING.leadTimeMinutes * 60 * 1000;
    if (!selectedMs || selectedMs < earliest || !datetimeInput.value) {
      if (selectedMs && selectedMs < earliest) {
        clearChosenTime();
        try { boot(new Date()); } catch (err) { /* keep the form usable */ }
        if (selectedKey && schedule.byKey[selectedKey] && schedule.byKey[selectedKey].enabled) {
          selectDate(selectedKey);
        } else {
          selectedKey = '';
          paintSlots('');
        }
        summaryEl.textContent = 'Choose a later time. That one is too soon.';
      }
      datetimeInput.setCustomValidity('Choose a date and a time.');
      datetimeInput.reportValidity();
      return;
    }
    datetimeInput.setCustomValidity('');
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    if (form.getAttribute('data-submitting') === '1') return;
    form.setAttribute('data-submitting', '1');

    var when = datetimeInput.value;
    if (subjectInput) subjectInput.value = ameridexBooking.subjectFor(when);
    if (nextInput) nextInput.value = thankYouUrl(when);
    form.action = BOOKING.formEndpoint;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
    }

    var body;
    try { body = new FormData(form); } catch (err) {
      form.removeAttribute('data-submitting');
      resetSubmit();
      showError();
      return;
    }

    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 60000);

    fetch(BOOKING.formEndpoint, {
      method: 'POST',
      body: body,
      headers: { Accept: 'application/json' },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw new Error('Formspree status ' + res.status);
      try {
        if (typeof window.fbq === 'function') window.fbq('track', 'Lead', { content_name: 'Project Call' });
      } catch (err) {}
      window.location.href = thankYouUrl(when);
    }).catch(function () {
      clearTimeout(timer);
      form.removeAttribute('data-submitting');
      resetSubmit();
      showError();
    });
  });

  window.addEventListener('pageshow', function () {
    form.removeAttribute('data-submitting');
    resetSubmit();
  });
})();


(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  var toggle = document.getElementById('book-fallback-toggle');
  var panel = document.getElementById('book-fallback');
  var calError = document.getElementById('book-cal-error');
  var embedRoot = document.getElementById('my-cal-inline-15-minute-project-call');

  function openFallback() {
    if (!panel || !toggle) return;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
  }

  function closeFallback() {
    if (!panel || !toggle) return;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  }

  if (toggle && panel) {
    toggle.addEventListener('click', function () {
      if (panel.hidden) openFallback();
      else closeFallback();
    });
  }

  function calIframe() {
    return embedRoot ? embedRoot.querySelector('iframe') : null;
  }

  function markLoaded() {
    if (embedRoot) embedRoot.setAttribute('data-cal-loaded', '1');
    if (calError) calError.hidden = true;
  }

  function markFailed() {
    if (embedRoot) embedRoot.setAttribute('data-cal-loaded', '0');
    if (calError) calError.hidden = false;
  }

  if (!embedRoot) return;

  var started = Date.now();
  var timer = setInterval(function () {
    var iframe = calIframe();
    if (iframe && (iframe.getAttribute('src') || iframe.src)) {
      clearInterval(timer);
      markLoaded();
      return;
    }
    if (Date.now() - started > 12000) {
      clearInterval(timer);
      if (!calIframe()) markFailed();
    }
  }, 300);
})();


(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  var CAL_NS = '15-minute-project-call';
  var CAL_LINK = 'ameridex/15-minute-project-call';
  var QUESTION_ID = 'What-are-you-working-on';
  var PROJECTS = {
    'new-deck': {
      cal: 'New deck',
      line: 'You are booking a call about a new deck.',
      notes: ''
    },
    're-deck': {
      cal: 'Re-deck',
      line: 'You are booking a call about a re-deck.',
      notes: ''
    },
    'dry-space': {
      cal: 'Under-deck dry space',
      line: 'You are booking a call about an under-deck dry space.',
      notes: ''
    },
    'porch': {
      cal: 'Porch',
      line: 'You are booking a call about a porch.',
      notes: ''
    },
    'trade': {
      cal: 'Other',
      line: 'You are booking a call as a contractor or dealer.',
      notes: 'Contractor or dealer inquiry.'
    }
  };

  var picker = document.getElementById('book-project-picker');
  var lineEl = document.getElementById('book-project-line');
  var thanksEl = document.getElementById('book-thanks');
  var calPanel = document.getElementById('book-cal-panel');
  var nextEl = document.getElementById('book-next-open');
  var selectedKey = '';

  function nsApi() {
    try {
      return window.Cal && Cal.ns && Cal.ns[CAL_NS];
    } catch (err) {
      return null;
    }
  }

  function mountCalEmbed() {
    var root = document.getElementById('my-cal-inline-15-minute-project-call');
    var api = nsApi();
    if (!root || !api) return;
    root.innerHTML = '';
    var config = { layout: 'month_view', theme: 'light' };
    var project = selectedKey ? PROJECTS[selectedKey] : null;
    if (project) {
      config[QUESTION_ID] = project.cal;
      if (project.notes) config.notes = project.notes;
    }
    api('inline', {
      elementOrSelector: '#my-cal-inline-15-minute-project-call',
      config: config,
      calLink: CAL_LINK
    });
  }

  function showThanks() {
    if (thanksEl) thanksEl.hidden = false;
    if (calPanel) calPanel.hidden = true;
    var lifestyle = document.querySelector('.book-lifestyle');
    if (lifestyle) lifestyle.hidden = true;
    if (thanksEl && thanksEl.focus) {
      thanksEl.setAttribute('tabindex', '-1');
      thanksEl.focus();
    }
  }

  window.ameridexShowBookingThanks = showThanks;

  if (picker) {
    picker.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-project]') : null;
      if (!btn) return;
      selectedKey = btn.getAttribute('data-project');
      Array.prototype.forEach.call(picker.querySelectorAll('button[data-project]'), function (el) {
        el.setAttribute('aria-pressed', el === btn ? 'true' : 'false');
      });
      var project = PROJECTS[selectedKey];
      if (lineEl && project) lineEl.textContent = project.line;
      mountCalEmbed();
    });
  }

  function formatNextOpen(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    var pretty = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date);
    pretty = String(pretty).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ');
    return 'Next Open Time: ' + pretty + ' ET';
  }

  function loadNextOpen() {
    if (!nextEl || !window.fetch) return;
    var now = new Date();
    var end = new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000);
    function ymd(date) {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(date);
      var map = {};
      parts.forEach(function (part) { map[part.type] = part.value; });
      return map.year + '-' + map.month + '-' + map.day;
    }
    var url = 'https://api.cal.com/v2/slots?eventTypeSlug=15-minute-project-call&username=ameridex&start=' +
      encodeURIComponent(ymd(now)) + '&end=' + encodeURIComponent(ymd(end)) + '&timeZone=America/New_York';
    fetch(url, {
      headers: { 'cal-api-version': '2024-09-04', 'Accept': 'application/json' }
    }).then(function (res) {
      if (!res.ok) throw new Error('slots ' + res.status);
      return res.json();
    }).then(function (payload) {
      var data = payload && payload.data;
      if (!data) throw new Error('no slots');
      var dates = Object.keys(data).sort();
      var i, j, slots, start, when;
      for (i = 0; i < dates.length; i++) {
        slots = data[dates[i]] || [];
        for (j = 0; j < slots.length; j++) {
          start = slots[j] && slots[j].start;
          if (!start) continue;
          when = new Date(start);
          if (when.getTime() > now.getTime()) {
            var label = formatNextOpen(start);
            if (!label) return;
            nextEl.textContent = label;
            nextEl.hidden = false;
            return;
          }
        }
      }
    }).catch(function () {
      nextEl.hidden = true;
      nextEl.textContent = '';
    });
  }

  loadNextOpen();
})();
