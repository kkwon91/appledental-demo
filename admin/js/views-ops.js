/* 관리자 — 운영: 대시보드 · 상담 신청 · 병원 확인 필요
   상담 신청은 사이트 운영 서버에서 읽고(목록), 상태·메모·연락처 열람 기록·지우기도 서버에 남긴다(js/remote.js). */
(function () {
  'use strict';
  var w = window;
  var d = document;
  var AA = w.AA;
  var esc = AA.esc;
  var icon = AA.icon;

  // ════════════════════════════════════════════════════════════════════════
  // 상담 신청 모델 — 서버(사이트 운영 서버)의 문의 기록. 홈페이지 신청서(10-consult.js)가 보낸 그대로다.
  //   서버 상태 글자(신규·연락함·완료·스팸) ↔ 화면 열쇠(new·contacted·done·spam)
  // ════════════════════════════════════════════════════════════════════════
  var STATUS = { new: '신규', contacted: '연락함', done: '완료', spam: '스팸' };
  var STATUS_ORDER = ['new', 'contacted', 'done', 'spam'];
  var ST_IN = { '신규': 'new', '연락함': 'contacted', '완료': 'done', '스팸': 'spam' };
  var REF_NAMES = [
    [/m\.search\.naver\.com/, '네이버 검색(모바일)'], [/search\.naver\.com/, '네이버 검색'], [/(^|\.)naver\.com/, '네이버'],
    [/google\./, '구글 검색'], [/chatgpt\.com|chat\.openai\.com/, 'ChatGPT'], [/perplexity\.ai/, 'Perplexity'],
    [/gemini\.google\.com/, 'Gemini'], [/claude\.ai/, 'Claude'], [/pf\.kakao\.com|kakao\.com/, '카카오톡'], [/daum\.net/, '다음 검색'],
  ];
  var AI_REF = /chatgpt\.com|chat\.openai\.com|perplexity\.ai|gemini\.google\.com|claude\.ai/;
  function siteBase() {
    var s = AA.seed && AA.seed.site;
    var fromLoc = String(w.location.pathname).replace(/admin\/(index\.html)?$/, '');
    return fromLoc && fromLoc !== w.location.pathname ? fromLoc : (s && s.base) || '/';
  }
  function sitePath(p) {
    var base = siteBase();
    var s = String(p || '');
    if (s.indexOf(base) === 0) s = '/' + s.slice(base.length);
    if (!s) s = '/';
    return s;
  }
  function fmtPhone(digits) {
    var v = String(digits || '').replace(/\D/g, '');
    if (/^02/.test(v)) return v.length > 9 ? v.replace(/^(02)(\d{4})(\d+)/, '$1-$2-$3') : v.replace(/^(02)(\d{3})(\d+)/, '$1-$2-$3');
    if (v.length > 10) return v.replace(/^(\d{3})(\d{4})(\d+)/, '$1-$2-$3');
    if (v.length > 6) return v.replace(/^(\d{3})(\d{3})(\d+)/, '$1-$2-$3');
    return v;
  }
  /** 서버 문의 기록 → 화면용 */
  function norm(r) {
    var at = r.at && !isNaN(Date.parse(r.at)) ? r.at : new Date().toISOString();
    var digits = String(r.phone || '').replace(/\D/g, '');
    return {
      id: String(r.id || ''), test: !!r.test, createdAt: at,
      name: String(r.name || '(이름 없음)').slice(0, 40), phone: fmtPhone(digits), phoneDigits: digits,
      subject: String(r.subject || ''), contactTime: String(r.time || ''), message: String(r.msg || '').slice(0, 2000),
      selfcheckResult: String(r.selfcheck || '').slice(0, 2000), source: String(r.src || ''), page: String(r.page || ''),
      referrer: String(r.ref || ''), utm: r.utm && typeof r.utm === 'object' ? r.utm : {}, adConsent: !!r.mkt,
      status: ST_IN[r.status] || 'new', memo: String(r.memo || ''),
      notes: Array.isArray(r.notes) ? r.notes.slice(-50) : [], // 통화 기록(서버 inquiry_notes, 오래된 순)
    };
  }
  /** 글 t 에서 가장 먼저 나오는 항목(list 가운데 name(x) 가 글에 든 것) — 같은 자리에서 시작하면 더 긴 이름
      (앞부분이 같은 이름끼리 짧은 쪽이 이기지 않게), 그래도 같으면 목록 순서. 없으면 null */
  function firstIn(t, list, name) {
    var best = null;
    var at = -1;
    var len = 0;
    (list || []).forEach(function (x) {
      var nm = String((x && name(x)) || '');
      var i = nm ? t.indexOf(nm) : -1;
      if (i < 0) return;
      if (!best || i < at || (i === at && nm.length > len)) { best = x; at = i; len = nm.length; }
    });
    return best;
  }
  /** 서버 요청 실패 공통 처리 — 로그인이 풀렸으면 로그인 화면으로, 아니면 알림 */
  function fail(e) {
    if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
    AA.toast('서버에 저장하지 못했습니다. 잠시 뒤 다시 해 주세요');
  }
  AA.leads = {
    STATUS: STATUS,
    NOTE_KIND: { call: '통화함', missed: '부재중', recall: '다시 연락', booked: '예약 완료', memo: '메모' },
    /** 가장 최근 통화 기록 */
    lastNote: function (l) { var n = l && l.notes; return n && n.length ? n[n.length - 1] : null; },
    /** 다시 연락할 날 = 가장 최근 통화 기록에 적은 날(그 뒤 기록이 날을 비우면 없음) */
    next: function (l) { var n = this.lastNote(l); return n && /^\d{4}-\d{2}-\d{2}$/.test(n.next || '') ? n.next : ''; },
    /** 다시 연락할 날이 오늘이거나 지났고, 아직 끝나지 않은 신청 */
    recallDue: function (l) { var nx = this.next(l); return !!nx && nx <= AA.kst().ymd && (l.status === 'new' || l.status === 'contacted'); },
    cache: [],        // 서버에서 읽어 온 신청(화면용)
    state: 'idle',    // idle | loading | ok | error
    loadedAt: 0,
    audits: {},       // 신청 번호 → 처리 기록(서버)
    /** 서버에서 목록을 다시 읽는다. quiet = 1분마다 도는 새로 고침(실패해도 화면을 바꾸지 않는다) */
    load: function (quiet) {
      var self = this;
      if (!AA.remote || !AA.remote.on) { self.state = 'error'; return Promise.resolve(false); }
      if (!quiet) self.state = 'loading';
      return AA.remote.admin('inqList').then(function (r) {
        var before = self.loadedAt ? self.cache.filter(function (l) { return l.status === 'new'; }).length : -1;
        self.cache = (r.inquiries || []).map(norm).sort(function (a, b) { return Date.parse(b.createdAt) - Date.parse(a.createdAt); });
        self.state = 'ok';
        self.loadedAt = Date.now();
        var now = self.cache.filter(function (l) { return l.status === 'new'; }).length;
        if (quiet && before > -1 && now > before) AA.toast('새 상담 신청이 들어왔습니다');
        return true;
      }, function (e) {
        if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return false; }
        if (!quiet || !self.loadedAt) self.state = 'error';
        return false;
      }).then(function (ok) {
        if (!AA.session.on()) return ok;
        AA.refreshBadges();
        var on = AA.route && /^(dashboard|leads|promo|selfcheck|changes)$/.test(AA.route.name);
        if (on && !AA.drawer.el && !d.querySelector('.ad-dialog')) {
          var typing = d.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(d.activeElement.tagName) && d.activeElement.type !== 'checkbox';
          if (!quiet || !typing) AA.rerender();
        }
        return ok;
      });
    },
    all: function () { return this.cache; },
    get: function (id) { return this.cache.filter(function (l) { return l.id === id; })[0] || null; },
    /** 상태 바꾸기 — 화면을 먼저 바꾸고, 서버가 거절하면 되돌린다 */
    setStatus: function (id, status) {
      var l = this.get(id);
      if (!l || l.status === status || !STATUS[status]) return Promise.resolve(false);
      var prev = l.status;
      l.status = status;
      return AA.remote.admin('inqStatus', { id: id, status: STATUS[status] }).then(function () { return true; }, function (e) { l.status = prev; throw e; });
    },
    setMemo: function (id, memo) {
      var l = this.get(id);
      if (!l) return Promise.resolve(false);
      return AA.remote.admin('inqMemo', { id: id, memo: memo }).then(function () { l.memo = memo; return true; });
    },
    remove: function (id) {
      var self = this;
      return AA.remote.admin('inqDelete', { id: id }).then(function () { self.cache = self.cache.filter(function (l) { return l.id !== id; }); delete self.audits[id]; return true; });
    },
    loadAudits: function (id) {
      var self = this;
      return AA.remote.admin('inqAudit', { id: id }).then(function (r) { self.audits[id] = r.audits || []; return self.audits[id]; });
    },
    where: function (l) { return AA.pageLabel(sitePath(l.page)) || '홈'; },
    whereShort: function (l) { var p = sitePath(l.page); return p === '/' ? '홈' : AA.pageLabel(p); },
    from: function (l) {
      var r = l.referrer;
      if (!r) return { label: l.utm && l.utm.utm_source ? '광고·링크(' + l.utm.utm_source + ')' : '직접 방문', ai: false };
      try {
        var u = new URL(r, w.location.href);
        var site = AA.seed.site || {};
        var same = u.origin === w.location.origin || u.origin === site.demoOrigin || u.origin === site.productionOrigin;
        if (same) { var p = sitePath(u.pathname); return { label: (p === '/' ? '홈' : AA.pageLabel(p)) + '에서 이동', internal: true, ai: false }; }
        for (var i = 0; i < REF_NAMES.length; i++) if (REF_NAMES[i][0].test(u.hostname)) return { label: REF_NAMES[i][1], ai: AI_REF.test(u.hostname) };
        return { label: u.hostname, ai: false };
      } catch (e) { return { label: r.slice(0, 40), ai: false }; }
    },
    /** 자가진단 결과 글 → { area, areaId, level, levelLabel, age, text }.
        이름은 글에서 '가장 먼저 나오는 것'을 고른다(firstIn) — 앱이 넘기는 summary 는 '영역 · 연령대 · 결과 단계(제목) · 증상 · 해당 답'
        순서라, 뒤쪽 질문·증상 글에 다른 영역·연령대·단계 이름이 들어 있어도 앞 칸의 이름이 이긴다.
        영역은 이름(label)으로 먼저 찾고, 이름이 없을 때만 id 로 찾는다. 단계는 '결과 ' 바로 뒤 이름을 먼저 찾고, 없으면 가장 먼저 나오는 단계 이름 */
    sc: function (text) {
      var t = String(text || '');
      if (!t) return null;
      var S = AA.seed.selfcheck || {};
      var LVS = [{ id: 'urgent', label: '진료 권장' }, { id: 'caution', label: '주의' }, { id: 'mild', label: '경미' }, { id: 'normal', label: '정상 범위' }];
      var lv = firstIn(t, LVS, function (x) { return '결과 ' + x.label; }) || firstIn(t, LVS, function (x) { return x.label; });
      var area = firstIn(t, S.areas, function (a) { return a.label; }) || firstIn(t, S.areas, function (a) { return a.id; });
      var age = firstIn(t, S.ages, function (a) { return a.label; });
      return { area: area ? area.label : '', areaId: area ? area.id : '', level: lv ? lv.id : '', levelLabel: lv ? lv.label : '', age: age ? age.label : '', text: t };
    },
  };
  AA.badges.leads = function () { return AA.leads.all().filter(function (l) { return l.status === 'new' || AA.leads.recallDue(l); }).length; };
  AA.actions['lead-reload'] = function () { AA.leads.load().then(function (ok) { if (ok) AA.toast('상담 신청을 새로 불러왔습니다'); }); };
  function statusBadge(s) {
    var ic = s === 'done' ? icon('check') : '';
    return '<span class="ad-badge ad-badge--' + esc(s) + '">' + ic + esc(STATUS[s] || s) + '</span>';
  }
  AA.statusBadge = statusBadge;
  var TEST_BADGE = '<span class="ad-badge ad-badge--example">시험</span>';
  function lvlHtml(sc) {
    if (!sc || !sc.level) return sc ? '<span class="ad-badge ad-badge--plain">결과 첨부</span>' : '<span class="muted">—</span>';
    return '<span class="ad-lvl ad-lvl--' + esc(sc.level) + '">' + esc(sc.levelLabel) + '</span>';
  }
  /** 서버 연결·불러오기 상태 안내(정상일 땐 빈 글) */
  function stateNote() {
    var L = AA.leads;
    if (!AA.remote || !AA.remote.on) return '<p class="ad-note ad-note--warn" style="margin-bottom:14px"><span>' + icon('warn') + '</span><span><span class="ad-note__t">운영 서버 연결 전입니다.</span> 상담 신청을 받을 서버 주소가 아직 설정되지 않았습니다.</span></p>';
    if (L.state === 'error') return '<p class="ad-note ad-note--warn" style="margin-bottom:14px"><span>' + icon('warn') + '</span><span><span class="ad-note__t">상담 신청을 불러오지 못했습니다.</span> 인터넷 연결을 확인한 뒤 다시 불러와 주세요. <button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-reload">다시 불러오기</button></span></p>';
    if (!L.loadedAt) return '<p class="ad-note" style="margin-bottom:14px"><span>' + icon('info') + '</span><span>상담 신청을 불러오는 중입니다…</span></p>';
    return '';
  }

  // ════════════════════════════════════════════════════════════════════════
  // 병원 확인 필요(내부 원문 141건 → 주제 25건, seed.checks)
  //   공개되는 파일에는 주제(분야·제목·관련 페이지)만 싣는다 — 자세한 질문은 병원에 따로 보내는 확인 질문지(비공개)에 있다.
  //   홈페이지를 여는 동안 쓰는 목록이라 실서비스 빌드에는 싣지 않는다(목록이 비면 대시보드에서 이 칸이 사라진다).
  // ════════════════════════════════════════════════════════════════════════
  var CHECK_STATUS = [['ask', '확인 요청'], ['answered', '답변 받음'], ['applied', '반영 완료'], ['hold', '보류']];
  AA.checks = {
    STATUS: CHECK_STATUS,
    list: function () {
      var ov = AA.store.get(AA.KEYS.checks, {}) || {};
      return (AA.seed.checks || []).map(function (c) { var o = ov[c.id]; return Object.assign({}, c, { status: (o && o.status) || c.status || 'ask', note: (o && o.note) || '' }); });
    },
    open: function () { return this.list().filter(function (c) { return c.status !== 'applied'; }); },
    forDoctor: function (id) { return this.list().filter(function (c) { return (c.doctors || []).indexOf(id) > -1 && c.status !== 'applied'; }); },
  };
  var checkUi = { area: '', all: false };
  function checksPanel(opts) {
    opts = opts || {};
    var list = AA.checks.list();
    var areas = [];
    list.forEach(function (c) { if (areas.indexOf(c.area) < 0) areas.push(c.area); });
    var shown = list.filter(function (c) { return !checkUi.area || c.area === checkUi.area; });
    shown.sort(function (a, b) { var r = (a.status === 'applied') - (b.status === 'applied'); if (r) return r; return (b.priority === 'high') - (a.priority === 'high'); });
    var limit = checkUi.all || checkUi.area ? shown.length : 8;
    var applied = list.filter(function (c) { return c.status === 'applied'; }).length;
    var answered = list.filter(function (c) { return c.status === 'answered'; }).length;
    var high = list.filter(function (c) { return c.priority === 'high' && c.status !== 'applied'; }).length;
    var items = shown.slice(0, limit).map(function (c) {
      var opts2 = CHECK_STATUS.map(function (s) { return '<option value="' + s[0] + '"' + (c.status === s[0] ? ' selected' : '') + '>' + esc(s[1]) + '</option>'; }).join('');
      return '<li class="ad-checks__item' + (c.status === 'applied' ? ' is-done' : '') + '" id="chk-' + esc(c.id) + '">' +
        '<div><p class="ad-checks__meta"><span class="ad-checks__area">' + esc(c.area) + '</span>' + (c.priority === 'high' ? '<span class="ad-badge ad-badge--ink">중요</span>' : '') +
        (c.status === 'answered' ? '<span class="ad-badge ad-badge--contacted">답변 받음</span>' : c.status === 'applied' ? '<span class="ad-badge ad-badge--done">' + icon('check') + '반영 완료</span>' : c.status === 'hold' ? '<span class="ad-badge ad-badge--spam">보류</span>' : '') + '</p>' +
        '<h3 class="ad-checks__t">' + esc(c.title) + '</h3>' + (c.text ? '<p class="ad-checks__text">' + esc(c.text) + '</p>' : '') +
        '<p class="ad-checks__pages">' + (c.pages || []).slice(0, 4).map(function (p) { return AA.siteLink(p); }).join('') + '<span class="muted">비슷한 확인 ' + esc(c.merged) + '건을 합쳤습니다</span></p></div>' +
        '<div class="ad-checks__ctl"><label class="ad-field"><span class="ad-field__label">진행</span><select class="ad-select ad-input--sm" data-change="check-status" data-id="' + esc(c.id) + '" aria-label="' + esc(c.title) + ' 진행 상태">' + opts2 + '</select></label></div></li>';
    }).join('');
    return '<section class="ad-card" id="dash-checks" aria-labelledby="dash-checks-t">' +
      '<div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-checks-t">병원 확인 필요 <span class="muted tnum">' + (list.length - applied) + '건</span></h2>' +
      '<p class="ad-card__sub">새 홈페이지를 만들며 원본끼리 엇갈리거나 근거가 필요한 내용을 주제별로 모았습니다. 병원에서 알려 주시면 모든 페이지를 같은 값으로 맞춥니다. 이 화면에는 주제만 싣고, 자세한 질문은 병원에 따로 보내 드리는 확인 질문지에 있습니다. 진행 표시는 서버에 저장되어 다른 관리자와 함께 봅니다.</p></div>' +
      '<div class="ad-actions"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="check-copy">' + icon('copy') + '확인 주제 목록 복사</button></div></div>' +
      '<div class="ad-grid ad-grid--4" style="margin-bottom:14px">' +
      miniStat('남은 확인', (list.length - applied) + '건') + miniStat('중요', high + '건') + miniStat('답변 받음', answered + '건') + miniStat('반영 완료', applied + '건') + '</div>' +
      '<div class="ad-chips" role="group" aria-label="분야로 거르기" style="margin-bottom:12px">' +
      ['전체'].concat(areas).map(function (a) {
        var on = a === '전체' ? !checkUi.area : checkUi.area === a;
        var n = a === '전체' ? list.length : list.filter(function (c) { return c.area === a; }).length;
        return '<button type="button" class="ad-chip" aria-pressed="' + on + '" data-act="check-area" data-area="' + esc(a === '전체' ? '' : a) + '">' + esc(a) + ' <span class="ad-chip__n">' + n + '</span></button>';
      }).join('') + '</div>' +
      '<ul class="ad-checks">' + items + '</ul>' +
      (shown.length > limit ? '<p style="margin-top:12px"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="check-all">모두 보기 (' + shown.length + '건)</button></p>' : '') +
      '</section>';
  }
  function miniStat(k, v) { return '<div class="ad-card" style="padding:12px 14px"><p class="ad-kpi__label" style="font-size:var(--fs-xs)">' + esc(k) + '</p><p style="font-size:24px;font-weight:700;letter-spacing:-.02em">' + esc(v) + '</p></div>'; }
  var checkActions = {
    'check-area': function (el) { checkUi.area = el.getAttribute('data-area') || ''; AA.rerender(); },
    'check-all': function () { checkUi.all = true; AA.rerender(); },
    'check-copy': function () {
      var open = AA.checks.open();
      var H = AA.seed.hospital || {};
      var text = H.name + ' 홈페이지 리뉴얼 — 병원 확인 주제 ' + open.length + '건(자세한 질문은 확인 질문지)\n\n' + open.map(function (c, i) {
        return (i + 1) + '. [' + c.area + '] ' + c.title + (c.text ? '\n' + c.text : '') + '\n관련 페이지: ' + (c.pages || []).map(function (p) { return AA.pageLabel(p); }).join(', ');
      }).join('\n\n');
      var done = function () { AA.toast('확인 주제 ' + open.length + '건을 복사했습니다'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { AA.download('병원확인요청.txt', text); });
      else AA.download('병원확인요청.txt', text);
    },
  };
  var checkChange = {
    'check-status': function (el) {
      var id = el.getAttribute('data-id');
      AA.patch(AA.KEYS.checks, id, { status: el.value });
      var name = CHECK_STATUS.filter(function (s) { return s[0] === el.value; })[0];
      AA.toast('‘' + (AA.checks.list().filter(function (c) { return c.id === id; })[0] || {}).title + '’ → ' + (name ? name[1] : el.value));
      AA.rerender();
    },
  };


  // ════════════════════════════════════════════════════════════════════════
  // 대시보드 — 처리할 일 먼저(기간과 상관없이 전부), 그 아래 기간 선택 바(기본 7일)로 숫자를 본다.
  //   실제 기록만: 상담 신청 = 서버, 자가진단 = 서버 방문 기록 요약, 병원 확인 = 홈페이지를 만들며 모은 확인 주제
  // ════════════════════════════════════════════════════════════════════════
  function dayCounts(list, n, pick) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var day = AA.addDays(AA.REF, -i);
      out.push({ day: day, n: list.filter(function (x) { return AA.ymdOf(pick(x)) === day || (i === 0 && AA.ymdOf(pick(x)) > day); }).length });
    }
    return out;
  }
  AA.dayCounts = dayCounts;
  /** 기간: today · yday · 7 · 30 · 90 · all → { from, to(포함, ymd), days(통계 요청 기간), label } */
  var PERIODS = [['today', '오늘'], ['yday', '어제'], ['7', '7일'], ['30', '30일'], ['90', '90일'], ['all', '전체']];
  AA.PERIODS = PERIODS;
  AA.period = function (p) {
    var R = AA.REF;
    if (p === 'today') return { from: R, to: R, days: 1, label: '오늘', n: 1 };
    if (p === 'yday') { var y = AA.addDays(R, -1); return { from: y, to: y, days: 2, label: '어제', n: 1 }; }
    if (p === 'all') return { from: '0000-00-00', to: '9999-12-31', days: 180, label: '전체', n: 0 };
    var n = +p || 7;
    return { from: AA.addDays(R, -(n - 1)), to: '9999-12-31', days: n, label: '최근 ' + n + '일', n: n };
  };
  /** 직전 같은 길이 기간(비교용) — 전체는 없음 */
  function prevPeriod(p) {
    var P = AA.period(p);
    if (p === 'all') return null;
    if (p === 'today' || p === 'yday') { var x = AA.addDays(P.from, -1); return { from: x, to: x, label: p === 'today' ? '어제' : '그제' }; }
    return { from: AA.addDays(P.from, -P.n), to: AA.addDays(P.from, -1), label: '직전 ' + P.n + '일' };
  }
  function inRange(t, r) { var y = AA.ymdOf(t); return y >= r.from && y <= r.to; }
  AA.inRange = inRange;
  function rangeText(p) {
    var P = AA.period(p);
    if (p === 'all') return '기록 전체';
    if (P.from === AA.REF || p === 'today' || p === 'yday') return AA.fmt.date(P.from);
    return AA.fmt.dot(P.from) + ' ~ ' + AA.fmt.dot(AA.REF);
  }
  AA.periodBar = function (act, cur) {
    return '<div class="ad-filters ad-period"><div class="ad-field ad-field--auto"><span class="ad-field__label" id="' + esc(act) + '-l">기간</span><div class="ad-seg" role="group" aria-labelledby="' + esc(act) + '-l">' +
      PERIODS.map(function (x) { return '<button class="ad-seg__b" type="button" aria-pressed="' + (cur === x[0]) + '" data-act="' + esc(act) + '" data-v="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') +
      '</div></div><p class="ad-count ad-period__range">' + esc(rangeText(cur)) + '</p></div>';
  };
  var dash = { p: '7' };
  var HOUR = 3600000;
  function waitHours(l) { return (Date.now() - Date.parse(l.createdAt)) / HOUR; }
  function tile(o) {
    var tag = o.act ? 'button' : 'a';
    var attr = o.act ? ' type="button" data-act="' + o.act + '"' : ' href="' + o.href + '"';
    return '<' + tag + ' class="ad-due' + (o.alert && o.n ? ' is-alert' : '') + (o.n ? '' : ' is-zero') + '"' + attr + '><span class="ad-due__k">' + esc(o.k) + '</span>' +
      '<span class="ad-due__n">' + o.n + '<small>' + esc(o.unit || '건') + '</small></span><span class="ad-due__s">' + esc(o.s) + '</span></' + tag + '>';
  }
  AA.views.dashboard = {
    render: function () {
      var S = AA.seed;
      var H = S.hospital;
      var leads = AA.leads.all();
      var now = AA.kst();
      var st = AA.hours.status();
      // ── 처리할 일(기간과 상관없이) ──
      var waiting = leads.filter(function (l) { return l.status === 'new'; }).sort(function (a, b) { return Date.parse(a.createdAt) - Date.parse(b.createdAt); });
      var old = waiting.filter(function (l) { return waitHours(l) >= 24; });
      var recall = leads.filter(function (l) { return AA.leads.recallDue(l); }).sort(function (a, b) { return String(AA.leads.next(a)).localeCompare(String(AA.leads.next(b))); });
      var pend = AA.sync && AA.sync.loaded ? AA.sync.pending() : [];
      var checks = AA.checks.list();
      var openChecks = checks.filter(function (c) { return c.status !== 'applied'; });
      var loaded = !!AA.leads.loadedAt;
      var tiles = '<div class="ad-dues" role="list">' +
        '<div role="listitem">' + tile({ k: '연락 대기', n: waiting.length, s: waiting.length ? '가장 오래 기다린 신청 ' + AA.fmt.rel(waiting[0].createdAt) : '모든 신청에 연락했습니다', href: '#/leads?status=new' }) + '</div>' +
        '<div role="listitem">' + tile({ k: '24시간 넘은 대기', n: old.length, alert: true, s: old.length ? '하루가 지나도록 연락하지 못한 신청' : '하루 넘게 기다린 신청이 없습니다', href: '#/leads?status=new&old=1' }) + '</div>' +
        '<div role="listitem">' + tile({ k: '다시 연락할 날', n: recall.length, s: recall.length ? '통화 기록에 적은 날이 오늘이거나 지났습니다' : '오늘 다시 연락할 신청이 없습니다', href: '#/leads?status=recall' }) + '</div>' +
        '<div role="listitem">' + tile({ k: '홈페이지 반영 대기', n: pend.length, unit: '개 메뉴', s: pend.length ? pend.map(function (n) { return AA.sync.label[n] || n; }).join(' · ') : '반영을 기다리는 변경이 없습니다', act: 'pub-open' }) + '</div>' +
        '</div>';
      var items = [];
      var WAIT_MAX = 8; // 대시보드에는 오래 기다린 순으로 8건까지 — 나머지는 상담 신청 '신규' 탭에서 본다
      waiting.slice(0, WAIT_MAX).forEach(function (l) {
        var h = waitHours(l);
        items.push('<li><button class="ad-todo2" type="button" data-act="lead-open" data-id="' + esc(l.id) + '"><span class="ad-todo2__k">' + (h >= 24 ? '<span class="ad-badge ad-badge--flag">24시간 넘음</span>' : '<span class="ad-badge ad-badge--new">연락 대기</span>') + '</span>' +
          '<span class="ad-todo2__t">' + esc(l.name) + ' · ' + esc(l.subject === '미정' ? '잘 모르겠어요' : l.subject || '분야 미선택') + (l.test ? ' ' + TEST_BADGE : '') + '<span class="ad-todo2__s">' + esc(AA.fmt.dt(l.createdAt)) + ' 신청 · ' + esc(AA.fmt.rel(l.createdAt)) + (l.contactTime ? ' · 희망 ' + esc(l.contactTime) : '') + '</span></span><span class="ad-todo2__go" aria-hidden="true">' + icon('arrow') + '</span></button></li>');
      });
      if (waiting.length > WAIT_MAX) items.push('<li><a class="ad-todo2 ad-todo2--more" href="#/leads?status=new"><span class="ad-todo2__k"></span><span class="ad-todo2__t">연락 대기 ' + (waiting.length - WAIT_MAX) + '건 더 보기<span class="ad-todo2__s">상담 신청의 신규 탭에서 모두 봅니다</span></span><span class="ad-todo2__go" aria-hidden="true">' + icon('arrow') + '</span></a></li>');
      recall.forEach(function (l) {
        items.push('<li><button class="ad-todo2" type="button" data-act="lead-open" data-id="' + esc(l.id) + '"><span class="ad-todo2__k"><span class="ad-badge ad-badge--contacted">다시 연락</span></span>' +
          '<span class="ad-todo2__t">' + esc(l.name) + ' · ' + esc(l.subject || '분야 미선택') + '<span class="ad-todo2__s">다시 연락할 날 ' + esc(AA.fmt.date(AA.leads.next(l))) + (AA.leads.lastNote(l) && AA.leads.lastNote(l).text ? ' · ' + esc(String(AA.leads.lastNote(l).text).slice(0, 40)) : '') + '</span></span><span class="ad-todo2__go" aria-hidden="true">' + icon('arrow') + '</span></button></li>');
      });
      pend.forEach(function (n) {
        items.push('<li><button class="ad-todo2" type="button" data-act="pub-open"><span class="ad-todo2__k"><span class="ad-badge">반영 대기</span></span><span class="ad-todo2__t">' + esc(AA.sync.label[n] || n) + '<span class="ad-todo2__s">저장한 내용을 운영 담당자가 확인한 뒤 홈페이지에 반영합니다</span></span><span class="ad-todo2__go" aria-hidden="true">' + icon('arrow') + '</span></button></li>');
      });
      if (checks.length && openChecks.length) items.push('<li><a class="ad-todo2" href="#dash-checks" data-act="go-checks"><span class="ad-todo2__k"><span class="ad-badge">병원 확인</span></span><span class="ad-todo2__t">병원 확인 요청 ' + openChecks.length + '건에 답하기<span class="ad-todo2__s">진료 안내·가격·의료진 표기를 한 값으로 맞춥니다</span></span><span class="ad-todo2__go" aria-hidden="true">' + icon('arrow') + '</span></a></li>');
      var todo = '<section class="ad-card ad-sec" aria-labelledby="dash-todo-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-todo-t">처리할 일 <span class="muted tnum">' + (waiting.length + recall.length + pend.length + (checks.length && openChecks.length ? 1 : 0)) + '</span></h2><p class="ad-card__sub">기간과 상관없이 남은 일입니다 · 오래 기다린 신청부터</p></div>' +
        (loaded ? '' : '<span class="muted">상담 신청을 불러오는 중…</span>') + '</div>' +
        (items.length ? '<ul class="ad-todo2-list">' + items.join('') + '</ul>' : AA.emptyHtml('지금 처리할 일이 없습니다', '새 상담 신청이 들어오면 여기에 먼저 보입니다')) + '</section>';

      // ── 기간 숫자 ──
      var p = dash.p;
      var P = AA.period(p);
      var PV = prevPeriod(p);
      var real = leads.filter(function (l) { return l.status !== 'spam' && !l.test; }); // 통계는 스팸·시험 신청을 뺀다
      var inP = real.filter(function (l) { return inRange(l.createdAt, P); });
      var inPrev = PV ? real.filter(function (l) { return inRange(l.createdAt, PV); }) : null;
      var delta = inPrev ? inP.length - inPrev.length : 0;
      var scLeads = inP.filter(function (l) { return !!l.selfcheckResult; });
      var reached = inP.filter(function (l) { return l.status === 'contacted' || l.status === 'done'; }).length;
      var aiLeads = inP.filter(function (l) { return AA.leads.from(l).ai; }).length;
      AA.stats.load(P.days);
      var R = AA.stats.get(P.days);
      var scDone = null;
      if (R && R.sc) { scDone = 0; Object.keys(R.sc.daily || {}).forEach(function (day) { if (day >= P.from && day <= P.to) scDone += (R.sc.daily[day].c || 0); }); }
      var DEMO = !!(w.AA_OPS && w.AA_OPS.demo);
      var kpis = '<div class="ad-grid ad-grid--4">' +
        '<a class="ad-kpi" href="#/leads?period=' + esc(p) + '"><p class="ad-kpi__label">상담 신청</p><p class="ad-kpi__value">' + inP.length + '<small>건</small></p>' +
        '<p class="ad-kpi__sub">' + (inPrev ? esc(PV.label) + ' ' + inPrev.length + '건' + (delta ? ' · <span class="ad-delta ' + (delta > 0 ? 'ad-delta--up' : 'ad-delta--down') + '">' + (delta > 0 ? '▲ ' : '▼ ') + Math.abs(delta) + '건</span>' : ' · 같음') : '스팸·시험 신청은 세지 않습니다') + '</p></a>' +
        '<a class="ad-kpi" href="#/selfcheck"><p class="ad-kpi__label">자가진단 결과까지 본 사람</p><p class="ad-kpi__value' + (DEMO && scDone === 0 ? ' ad-kpi__value--un' : '') + '">' + (scDone == null ? (AA.stats.state[P.days] === 'error' ? '—' : '…') : DEMO && !scDone ? '<span class="ad-badge ad-badge--plain">미측정</span>' : AA.num(scDone)) + '<small>' + (scDone == null || (DEMO && !scDone) ? '' : '명') + '</small></p>' +
        '<p class="ad-kpi__sub">' + (DEMO && !scDone ? '시안 주소라 아직 기록을 모으지 않습니다' : '30초 안에 끝난 진단·10분 안 되풀이는 뺀 수') + '</p></a>' +
        '<a class="ad-kpi" href="#/leads?period=' + esc(p) + '"><p class="ad-kpi__label">자가진단 결과를 붙인 신청</p><p class="ad-kpi__value">' + scLeads.length + '<small>건</small></p>' +
        '<p class="ad-kpi__sub">' + (inP.length ? '이 기간 신청의 ' + AA.pct(scLeads.length, inP.length) : '이 기간 신청이 없습니다') + '</p></a>' +
        '<a class="ad-kpi" href="#/leads?period=' + esc(p) + '"><p class="ad-kpi__label">연락이 닿은 신청</p><p class="ad-kpi__value">' + reached + '<small>건</small></p>' +
        '<p class="ad-kpi__sub">' + (inP.length ? '상태가 연락함·완료인 신청 ' + AA.pct(reached, inP.length) : '—') + (aiLeads ? ' · AI 검색을 거친 신청 ' + aiLeads + '건' : '') + '</p></a>' +
        '</div>';
      // 신청 추이: 오늘·어제 = 시간대별, 7·30·90일 = 날짜별, 전체 = 달별
      var bars;
      var cap;
      if (p === 'today' || p === 'yday') {
        bars = [];
        for (var h = 0; h < 24; h++) bars.push({ label: h + '시', value: inP.filter(function (l) { return AA.kst(l.createdAt).hh === h; }).length });
        bars.forEach(function (b) { b.tip = [P.label + ' ' + b.label + '대', b.value + '건']; });
        cap = '시간대별 상담 신청';
      } else if (p === 'all') {
        var months = {};
        real.forEach(function (l) { var k = AA.kst(l.createdAt); var m = k.y + '.' + AA.pad(k.m); months[m] = (months[m] || 0) + 1; });
        bars = Object.keys(months).sort().map(function (m) { return { label: m, value: months[m], tip: [m, months[m] + '건'] }; });
        cap = '달별 상담 신청';
      } else {
        bars = dayCounts(real, P.n, function (l) { return l.createdAt; }).map(function (x) { return { label: AA.fmt.short(x.day), value: x.n, tip: [AA.fmt.date(x.day), x.n + '건'] }; });
        cap = '날짜별 상담 신청';
      }
      var trend = '<section class="ad-card" aria-labelledby="dash-tr-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-tr-t">' + esc(cap) + '</h2><p class="ad-card__sub">' + esc(rangeText(p)) + ' · 스팸·시험 신청 제외</p></div><a class="ad-arrow ad-card__more" href="#/leads?period=' + esc(p) + '">신청 목록</a></div>' +
        (bars.length ? AA.chart.html({ type: 'columns', data: bars, hot: p === 'today' || p === 'yday' ? null : 'last', unit: '건', height: 190, ariaLabel: cap + ' 막대 그래프' }) +
          AA.chart.table(cap, [p === 'today' || p === 'yday' ? '시간' : p === 'all' ? '달' : '날짜', '신청'], bars.map(function (x) { return [x.tip[0], x.value + '건']; }), [1]) : AA.emptyHtml('아직 신청이 없습니다')) + '</section>';
      var bySubj = {};
      inP.forEach(function (l) { var k = l.subject || '미선택'; bySubj[k] = (bySubj[k] || 0) + 1; });
      var subjRows = Object.keys(bySubj).map(function (k) { return { label: k === '미정' ? '잘 모르겠어요' : k, value: bySubj[k] }; }).sort(function (a, b) { return b.value - a.value; });
      if (subjRows.length) subjRows[0].hot = true;
      var subj = '<section class="ad-card" aria-labelledby="dash-subj-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-subj-t">진료 분야별 신청</h2><p class="ad-card__sub">' + esc(rangeText(p)) + ' · 가장 많은 분야를 강조</p></div></div>' +
        (subjRows.length ? AA.chart.html({ type: 'hbars', data: subjRows, unit: '건', ariaLabel: '진료 분야별 상담 신청 가로 막대 그래프' }) +
          AA.chart.table('진료 분야별 신청', ['진료 분야', '신청'], subjRows.map(function (x) { return [x.label, x.value + '건']; }), [1])
          : AA.emptyHtml('이 기간 신청이 없습니다')) + '</section>';

      // ── 자가진단(7일/전체) · 상담 단추(7일) · 홈페이지 고치기 ──
      AA.stats.load(7); AA.stats.load(180);
      var W7 = AA.stats.get(7); var ALL = AA.stats.get(180);
      var un = '<span class="ad-badge ad-badge--plain">미측정</span>';
      var seen = function (R0) { return !!(R0 && Object.keys(R0.daily || {}).length + Object.keys((R0.sc || {}).daily || {}).length); };
      var cell = function (R0, n) { return DEMO && !n && !seen(R0) ? un : R0 ? '<b class="tnum">' + AA.num(n) + '</b>회' : '<span class="muted">불러오는 중…</span>'; };
      var scSum = function (R0, k) { var dd = (R0 && R0.sc && R0.sc.daily) || {}; return Object.keys(dd).reduce(function (n, day) { return n + (dd[day][k] || 0); }, 0); };
      var evSum = function (R0, k) { var dd = (R0 && R0.daily) || {}; return Object.keys(dd).reduce(function (n, day) { return n + (dd[day][k] || 0); }, 0); };
      var linked = function (n) { return real.filter(function (l) { return l.selfcheckResult && (!n || AA.inLast(l.createdAt, n)); }).length; };
      var miniTable = function (cap, cols, rows) {
        return '<div class="ad-table-wrap"><table class="ad-table"><caption class="ad-sr">' + esc(cap) + '</caption><thead><tr>' + cols.map(function (c, i) { return '<th scope="col"' + (i ? ' class="num"' : '') + '>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr class="no-check">' + r.map(function (c, i) { return i ? '<td class="num">' + c + '</td>' : '<th scope="row">' + esc(c) + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
      };
      var scBox = '<section class="ad-card" aria-labelledby="dash-sc-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-sc-t">자가진단</h2><p class="ad-card__sub">전체는 방문 기록을 보관하는 최근 180일</p></div><a class="ad-arrow ad-card__more" href="#/selfcheck">통계</a></div>' +
        miniTable('자가진단', ['', '최근 7일', '전체'], [
          ['시작', cell(W7, scSum(W7, 's')), cell(ALL, scSum(ALL, 's'))],
          ['결과까지 봄', cell(W7, scSum(W7, 'c')), cell(ALL, scSum(ALL, 'c'))],
          ['결과를 붙인 상담 신청', '<b class="tnum">' + linked(7) + '</b>건', '<b class="tnum">' + linked(0) + '</b>건'],
        ]) + '</section>';
      var btnBox = '<section class="ad-card" aria-labelledby="dash-btn-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="dash-btn-t">상담 단추</h2><p class="ad-card__sub">최근 7일 동안 누른 수</p></div><a class="ad-arrow ad-card__more" href="#/monitor/visits">방문 자세히</a></div>' +
        miniTable('상담 단추', ['', '누른 수'], [['전화', 'call'], ['네이버 예약·플레이스', 'naver'], ['카카오톡', 'kakao'], ['상담 신청서를 봄', 'consult_open'], ['상담 신청을 마침', 'form_submit']].map(function (x) { return [x[0], cell(W7, evSum(W7, x[1]))]; })) + '</section>';
      var fix = '<section class="ad-sec" aria-labelledby="dash-fix-t"><h2 class="ad-sec__t" id="dash-fix-t">홈페이지 고치기</h2><ul class="ad-quick">' + [['clinics', '진료 페이지', '제목·첫 문단·자주 묻는 질문'], ['main', '첫 화면', '제목·사진·구간 순서'], ['popup', '팝업', '휴진 알림·맨 위 공지 띠'], ['pricing', '비급여', '항목과 금액'], ['hours', '진료시간', '요일별 시간·휴진일'], ['hospital', '푸터', '주소·전화·사업자 정보']].map(function (x) {
        return '<li><a class="ad-quick__a" href="#/' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></a></li>';
      }).join('') + '</ul></section>';

      return '<section class="ad-hello"><div><p class="ad-hello__date">' + esc(AA.fmt.full(now.ymd)) + ' · <span class="ad-dot ' + (st.state === 'open' ? 'ad-dot--green' : 'ad-dot--off') + '" aria-hidden="true"></span> ' + esc(st.long) + '</p>' +
        '<h1 class="ad-hello__title" id="ad-h1">' + esc(H.nameShort) + ' 홈페이지 관리</h1>' +
        '<p class="ad-hello__lead">' + (loaded ? '연락을 기다리는 신청 <b>' + waiting.length + '건</b>' + (old.length ? ', 그중 하루가 넘은 신청 <b>' + old.length + '건</b>' : '') + '입니다.' : '홈페이지로 들어온 상담 신청을 확인하고 연락 상태를 남기는 화면입니다.') + '</p></div>' +
        '<div class="ad-actions"><a class="ad-btn ad-btn--ink" href="#/leads?status=new">새 신청 처리하기</a></div></section>' +
        stateNote() + tiles + todo +
        '<h2 class="ad-sec__t ad-sec" style="margin-bottom:0">이용 현황</h2>' + AA.periodBar('dash-p', p) + kpis +
        '<div class="ad-grid ad-grid--2 ad-sec">' + trend + subj + '</div>' +
        '<div class="ad-grid ad-grid--even ad-sec">' + scBox + btnBox + '</div>' + fix +
        (checks.length ? '<div class="ad-sec">' + checksPanel() + '</div>' : '');
    },
    on: Object.assign({
      'go-checks': function () { var el = d.getElementById('dash-checks'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); var t = el.querySelector('h2'); if (t) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); } } },
      'lead-open': function (el) { openLead(el.getAttribute('data-id')); },
      'dash-p': function (el) { dash.p = el.getAttribute('data-v'); AA.rerender(); },
    }, checkActions, checkChange),
  };

  // ════════════════════════════════════════════════════════════════════════
  // 상담 신청 — 상태 탭 + 거르기 + 20건씩 쪽 넘김. 선택 삭제는 화면 안에서 한 번 더 확인한다.
  // ════════════════════════════════════════════════════════════════════════
  var PAGE = 20;
  var lf = { status: 'all', subject: '', where: '', sc: '', period: 'all', q: '', kind: '', old: '' };
  var sel = {};
  var pg = 1;
  var delAsk = false;
  function filtered(all) {
    var P = lf.period !== 'all' ? AA.period(lf.period) : null;
    return all.filter(function (l) {
      if (lf.status === 'recall') { if (!AA.leads.recallDue(l)) return false; }
      else if (lf.status !== 'all' && l.status !== lf.status) return false;
      if (lf.old && waitHours(l) < 24) return false;
      if (lf.subject && (l.subject || '미선택') !== lf.subject) return false;
      if (lf.where && AA.leads.whereShort(l) !== lf.where) return false;
      if (lf.sc === 'yes' && !l.selfcheckResult) return false;
      if (lf.sc === 'no' && l.selfcheckResult) return false;
      if (lf.sc && lf.sc !== 'yes' && lf.sc !== 'no') { var sc = AA.leads.sc(l.selfcheckResult); if (!sc || sc.level !== lf.sc) return false; }
      if (P && !inRange(l.createdAt, P)) return false;
      if (lf.kind === 'real' && l.test) return false;
      if (lf.kind === 'test' && !l.test) return false;
      if (lf.q) {
        var q = lf.q.trim();
        var hay = [l.name, l.subject, l.message, l.phoneDigits.slice(-4), l.selfcheckResult, l.memo, (l.notes || []).map(function (n) { return n.text; }).join(' ')].join(' ');
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function pageOf(list) {
    var pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (pg > pages) pg = pages;
    if (pg < 1) pg = 1;
    return { pages: pages, rows: list.slice((pg - 1) * PAGE, pg * PAGE), a: list.length ? (pg - 1) * PAGE + 1 : 0, b: Math.min(list.length, pg * PAGE) };
  }
  /** 쪽 넘김: 처음·끝·지금 쪽 앞뒤 2쪽 */
  AA.pager = function (act, cur, pages, total, a, b) {
    if (pages <= 1) return '<p class="ad-pager__info">' + (total ? a + '–' + b + ' / ' + total + '건' : '') + '</p>';
    var nums = [];
    for (var i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - cur) <= 2) nums.push(i);
    var html = '';
    var last = 0;
    nums.forEach(function (n) {
      if (last && n - last > 1) html += '<span class="ad-pager__gap" aria-hidden="true">…</span>';
      html += '<button class="ad-pager__b" type="button" data-act="' + act + '" data-v="' + n + '"' + (n === cur ? ' aria-current="page"' : '') + ' aria-label="' + n + '쪽">' + n + '</button>';
      last = n;
    });
    return '<nav class="ad-pager" aria-label="쪽 넘기기"><button class="ad-pager__b ad-pager__b--txt" type="button" data-act="' + act + '" data-v="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>‹ 이전</button>' + html +
      '<button class="ad-pager__b ad-pager__b--txt" type="button" data-act="' + act + '" data-v="' + (cur + 1) + '"' + (cur >= pages ? ' disabled' : '') + '>다음 ›</button><span class="ad-pager__info">' + a + '–' + b + ' / ' + total + '건</span></nav>';
  };
  function leadRow(l) {
    var sc = AA.leads.sc(l.selfcheckResult);
    var from = AA.leads.from(l);
    var ln = AA.leads.lastNote(l);
    var nx = AA.leads.next(l);
    return '<tr class="' + (l.status === 'new' ? 'is-new' : '') + (sel[l.id] ? ' is-sel' : '') + '">' +
      '<td class="cell-check"><label class="ad-check-hit"><input class="ad-check" type="checkbox" data-change="lead-sel" data-id="' + esc(l.id) + '"' + (sel[l.id] ? ' checked' : '') + ' aria-label="' + esc(l.name + ' ' + AA.fmt.dt(l.createdAt) + ' 신청 선택') + '"></label></td>' +
      '<td class="cell-head" data-label="이름"><button class="ad-rowbtn" type="button" data-act="lead-open" data-id="' + esc(l.id) + '">' + esc(l.name) + '</button>' + (l.test ? ' ' + TEST_BADGE : '') + '</td>' +
      '<td data-label="신청일시" class="tnum nw">' + esc(AA.fmt.dt(l.createdAt)) + '<br><span class="t-cell-sm">' + esc(AA.fmt.rel(l.createdAt)) + '</span></td>' +
      '<td data-label="연락처" class="tnum nw">' + esc(AA.maskPhone(l.phoneDigits)) + '</td>' +
      '<td data-label="진료 분야">' + esc(l.subject === '미정' ? '잘 모르겠어요' : l.subject || '—') + '</td>' +
      '<td data-label="신청 위치">' + esc(AA.leads.whereShort(l)) + '<br><span class="t-cell-sm">' + esc(from.label) + (from.ai ? ' · AI 검색' : '') + '</span></td>' +
      '<td data-label="자가진단">' + lvlHtml(sc) + (sc && sc.area ? '<br><span class="t-cell-sm">' + esc(sc.area) + '</span>' : '') + '</td>' +
      '<td data-label="희망 연락" class="t-cell-sm">' + esc(l.contactTime || '—') + '</td>' +
      '<td data-label="상태">' + statusBadge(l.status) + (ln ? '<br><span class="t-cell-sm">' + esc(NOTE_KIND[ln.kind] || '') + (nx && (l.status === 'new' || l.status === 'contacted') ? ' · ' + esc(AA.fmt.short(nx)) + ' 다시' : '') + '</span>' : '') + '</td></tr>';
  }
  AA.views.leads = {
    render: function (r) {
      if (r && r.query) {
        if (r.query.status && (STATUS[r.query.status] || r.query.status === 'all' || r.query.status === 'recall')) { lf.status = r.query.status; pg = 1; }
        if (r.query.period) { lf.period = r.query.period; pg = 1; }
        lf.old = r.query.old ? '1' : '';
      }
      var all = AA.leads.all();
      var list = filtered(all);
      var pp = pageOf(list);
      var cnt = function (s) { return all.filter(function (l) { return s === 'all' || (s === 'recall' ? AA.leads.recallDue(l) : l.status === s); }).length; };
      var subjects = []; all.forEach(function (l) { var k = l.subject || '미선택'; if (subjects.indexOf(k) < 0) subjects.push(k); });
      var wheres = []; all.forEach(function (l) { var k = AA.leads.whereShort(l); if (wheres.indexOf(k) < 0) wheres.push(k); });
      var selIds = Object.keys(sel).filter(function (k) { return sel[k]; });
      if (!selIds.length) delAsk = false;
      var opt = function (v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; };
      var loaded = AA.leads.loadedAt ? '<span class="muted" style="font-size:var(--fs-xs)">' + esc(AA.fmt.dt(new Date(AA.leads.loadedAt).toISOString())) + ' 기준 · 1분마다 새로 확인</span>' : '';
      var tabs = ['all'].concat(STATUS_ORDER.slice(0, 1)).concat(['recall']).concat(STATUS_ORDER.slice(1));
      return AA.head({ no: AA.no('leads'), eyebrow: '고객', title: '상담 신청',
        lead: '홈페이지 상담 신청서로 들어온 신청입니다. 연락처는 가려서 보이고, 번호를 열어 보면 기록이 남습니다. 통화한 뒤 통화 기록을 남기면 상태도 함께 바꿀 수 있습니다.',
        actions: '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-reload">' + icon('undo') + '새로 불러오기</button><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-csv">' + icon('download') + '목록 내려받기(CSV)</button><a class="ad-btn ad-btn--line ad-btn--sm" href="../consult/" target="_blank" rel="noopener">사이트 상담 신청서 열기<span class="ad-sr"> (새 창)</span></a>' }) +
        stateNote() +
        '<div class="ad-tabs" role="group" aria-label="상태로 거르기">' + tabs.map(function (s) {
          var n = cnt(s);
          return '<button class="ad-tab" type="button" aria-pressed="' + (lf.status === s) + '" data-act="lead-status-tab" data-s="' + s + '">' + esc(s === 'all' ? '전체' : s === 'recall' ? '다시 연락' : STATUS[s]) + ' <span class="ad-tab__n' + ((s === 'new' || s === 'recall') && n ? ' is-hot' : '') + '">' + n + '</span></button>';
        }).join('') + '</div>' +
        (lf.old ? '<p class="ad-note ad-note--warn" style="margin-bottom:12px"><span>' + icon('clock') + '</span><span>24시간 넘게 연락을 기다린 신청만 보고 있습니다. <button class="ad-linkbtn" type="button" data-act="lead-old-off">모두 보기</button></span></p>' : '') +
        '<div class="ad-filters">' +
        '<label class="ad-field"><span class="ad-field__label">진료 분야</span><select class="ad-select" data-change="lead-f" data-k="subject">' + opt('', '전체', lf.subject) + subjects.map(function (s) { return opt(s, s === '미정' ? '잘 모르겠어요' : s, lf.subject); }).join('') + '</select></label>' +
        '<label class="ad-field"><span class="ad-field__label">신청 위치</span><select class="ad-select" data-change="lead-f" data-k="where">' + opt('', '전체', lf.where) + wheres.map(function (s) { return opt(s, s, lf.where); }).join('') + '</select></label>' +
        '<label class="ad-field"><span class="ad-field__label">자가진단 결과</span><select class="ad-select" data-change="lead-f" data-k="sc">' + opt('', '전체', lf.sc) + opt('yes', '결과 첨부됨', lf.sc) + opt('urgent', '진료 권장', lf.sc) + opt('caution', '주의', lf.sc) + opt('mild', '경미', lf.sc) + opt('normal', '정상 범위', lf.sc) + opt('no', '첨부 없음', lf.sc) + '</select></label>' +
        '<label class="ad-field"><span class="ad-field__label">기간</span><select class="ad-select" data-change="lead-f" data-k="period">' + opt('all', '전체', lf.period) + PERIODS.filter(function (x) { return x[0] !== 'all'; }).map(function (x) { return opt(x[0], x[0] === 'today' || x[0] === 'yday' ? x[1] : '최근 ' + x[1], lf.period); }).join('') + '</select></label>' +
        '<label class="ad-field"><span class="ad-field__label">구분</span><select class="ad-select" data-change="lead-f" data-k="kind">' + opt('', '전체', lf.kind) + opt('real', '실제 신청', lf.kind) + opt('test', '시험 신청', lf.kind) + '</select></label>' +
        '<label class="ad-field ad-field--grow"><span class="ad-field__label">찾기</span><input class="ad-input" type="search" id="lead-q" value="' + esc(lf.q) + '" placeholder="이름·내용·번호 끝 4자리" data-input="lead-q"></label>' +
        '</div>' +
        (selIds.length ? '<div class="ad-bulk" role="group" aria-label="선택한 신청 처리"><span>선택 ' + selIds.length + '건</span><button class="ad-btn ad-btn--sm" type="button" data-act="lead-bulk" data-s="contacted">연락함으로</button><button class="ad-btn ad-btn--sm" type="button" data-act="lead-bulk" data-s="done">완료로</button><button class="ad-btn ad-btn--sm" type="button" data-act="lead-bulk" data-s="spam">스팸으로</button><button class="ad-btn ad-btn--sm" type="button" data-act="lead-del-ask" id="lead-del-ask"' + (delAsk ? ' aria-expanded="true"' : ' aria-expanded="false"') + '>' + icon('trash') + '삭제</button><button class="ad-btn ad-btn--sm ad-btn--ghost" type="button" data-act="lead-unsel" style="color:inherit">선택 해제</button></div>' : '') +
        (selIds.length && delAsk ? '<div class="ad-confirm" role="alertdialog" aria-labelledby="lead-del-t" aria-describedby="lead-del-m"><p class="ad-confirm__t" id="lead-del-t">선택한 신청 ' + selIds.length + '건을 삭제합니다.</p><p class="ad-confirm__m" id="lead-del-m">삭제하면 되돌릴 수 없습니다. 메모·통화 기록도 함께 지워집니다.</p>' +
          '<div class="ad-confirm__btns"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-del-no" id="lead-del-no">취소</button><button class="ad-btn ad-btn--danger ad-btn--sm" type="button" data-act="lead-del-yes">' + selIds.length + '건 삭제</button></div></div>' : '') +
        '<p class="ad-count" aria-live="polite">' + list.length + '건' + (list.length !== all.length ? ' (전체 ' + all.length + '건 중)' : '') + (loaded ? ' · ' + loaded : '') + '</p>' +
        '<div class="ad-table-wrap"><table class="ad-table ad-table--cards"><caption class="ad-sr">상담 신청 목록 ' + pg + '쪽</caption><thead><tr><th class="ad-th-check"><label class="ad-check-hit"><input class="ad-check" type="checkbox" data-change="lead-sel-all" aria-label="이 쪽의 신청 모두 선택"' + (pp.rows.length && pp.rows.every(function (l) { return sel[l.id]; }) ? ' checked' : '') + '></label></th><th>이름</th><th>신청일시</th><th>연락처</th><th>진료 분야</th><th>신청 위치</th><th>자가진단</th><th>희망 연락</th><th>상태</th></tr></thead><tbody>' +
        (pp.rows.length ? pp.rows.map(leadRow).join('') : '<tr class="no-check"><td colspan="9">' + (all.length ? AA.emptyHtml('조건에 맞는 신청이 없습니다', '거르기 조건을 바꿔 보세요') : AA.emptyHtml('아직 들어온 상담 신청이 없습니다', '홈페이지 상담 신청서로 신청이 들어오면 이 목록에 나타납니다')) + '</td></tr>') +
        '</tbody></table></div>' + AA.pager('lead-page', pg, pp.pages, list.length, pp.a, pp.b);
    },
    after: function (main, r) {
      if (r.param) setTimeout(function () { openLead(r.param); }, 30);
      if (delAsk) { var b = d.getElementById('lead-del-no'); if (b) b.focus(); }
    },
    on: {
      'lead-status-tab': function (el) { lf.status = el.getAttribute('data-s'); sel = {}; pg = 1; delAsk = false; AA.rerender(); },
      'lead-old-off': function () { lf.old = ''; pg = 1; try { w.history.replaceState(null, '', '#/leads?status=' + lf.status); } catch (e) { /* 주소만 그대로 */ } AA.rerender(); },
      'lead-open': function (el) { openLead(el.getAttribute('data-id')); },
      'lead-f': function (el) { lf[el.getAttribute('data-k')] = el.value; sel = {}; pg = 1; AA.rerender(); },
      'lead-q': function (el) { lf.q = el.value; pg = 1; clearTimeout(qT); qT = setTimeout(function () { AA.rerender(); }, 250); },
      'lead-page': function (el) { pg = +el.getAttribute('data-v') || 1; sel = {}; AA.render({ silent: true }); var t = d.querySelector('.ad-tabs'); if (t) t.scrollIntoView({ block: 'start' }); var f = d.querySelector('.ad-pager [aria-current="page"]'); if (f) f.focus({ preventScroll: true }); },
      'lead-sel': function (el) { sel[el.getAttribute('data-id')] = el.checked; AA.rerender(); },
      'lead-sel-all': function (el) { pageOf(filtered(AA.leads.all())).rows.forEach(function (l) { sel[l.id] = el.checked; }); AA.rerender(); },
      'lead-unsel': function () { sel = {}; delAsk = false; AA.rerender(); },
      'lead-bulk': function (el) {
        var s = el.getAttribute('data-s');
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        Promise.all(ids.map(function (id) { return AA.leads.setStatus(id, s); })).then(function () {
          sel = {};
          AA.toast(ids.length + '건을 ‘' + STATUS[s] + '’(으)로 바꿨습니다');
          AA.rerender();
        }, function (e) { fail(e); AA.leads.load(true); });
      },
      'lead-del-ask': function () { delAsk = !delAsk; AA.rerender(); },
      'lead-del-no': function () { delAsk = false; AA.rerender(); var b = d.getElementById('lead-del-ask'); if (b) b.focus(); },
      'lead-del-yes': function (el) {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        el.disabled = true;
        // 하나씩 지운다(서버가 한 건씩 기록을 남긴다)
        var done = 0;
        ids.reduce(function (p, id) { return p.then(function () { return AA.leads.remove(id).then(function () { done++; }); }); }, Promise.resolve()).then(function () {
          sel = {}; delAsk = false;
          AA.toast(done + '건을 삭제했습니다');
          AA.rerender();
        }, function (e) { sel = {}; delAsk = false; fail(e); AA.toast(done + '건을 삭제하고 멈췄습니다 — 남은 신청을 확인해 주세요'); AA.leads.load(true); });
      },
      'lead-csv': function () {
        var list = filtered(AA.leads.all());
        var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
        var rows = [['신청일시', '이름', '연락처(가림)', '진료 분야', '희망 연락 시간', '신청 위치', '유입', '자가진단 결과', '상태', '마지막 통화 기록', '다시 연락할 날', '문의 내용', '병원 메모', '구분']].concat(list.map(function (l) {
          var ln = AA.leads.lastNote(l);
          return [AA.fmt.dt(l.createdAt), l.name, AA.maskPhone(l.phoneDigits), l.subject, l.contactTime, AA.leads.whereShort(l), AA.leads.from(l).label, l.selfcheckResult, STATUS[l.status], ln ? (NOTE_KIND[ln.kind] || '') + (ln.text ? ' · ' + ln.text : '') : '', AA.leads.next(l) || '', l.message, l.memo, l.test ? '시험' : '실제'];
        }));
        AA.audit('상담 신청 목록 내려받기', list.length + '건');
        AA.download('상담신청_' + AA.kst().ymd + '.csv', '﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n'), 'text/csv;charset=utf-8');
        AA.toast('상담 신청 ' + list.length + '건을 내려받았습니다(연락처는 가림)');
      },
      // 서랍 안
      // 서랍 본문을 다시 그려도 포커스는 누른 버튼(같은 동작·같은 값)에 남는다(core.js AA.drawer.setBody)
      'lead-set': function (el) {
        var id = el.getAttribute('data-id'); var s = el.getAttribute('data-s');
        AA.leads.setStatus(id, s).then(function (changed) {
          if (changed) AA.toast('‘' + STATUS[s] + '’(으)로 바꿨습니다');
          refreshLead(id);
          return AA.leads.loadAudits(id).then(function () { refreshLead(id); });
        }).catch(function (e) { fail(e); refreshLead(id); });
        refreshLead(id);
      },
      // 번호는 서버에 열람 기록을 남긴 뒤에만 보인다
      'lead-phone': function (el) {
        var id = el.getAttribute('data-id');
        AA.remote.admin('inqPhone', { id: id }).then(function () {
          revealed[id] = true;
          refreshLead(id, '.ad-phone a');
          return AA.leads.loadAudits(id).then(function () { refreshLead(id, '.ad-phone a'); });
        }).catch(fail);
      },
      'lead-memo': function (el) {
        var id = el.getAttribute('data-id'); var ta = d.getElementById('lead-memo');
        AA.leads.setMemo(id, ta ? ta.value.slice(0, 1000) : '').then(function () {
          AA.toast('메모를 저장했습니다');
          return AA.leads.loadAudits(id).then(function () { refreshLead(id); });
        }).catch(fail);
      },
      // 통화 기록: 결과 종류 고르기 → 상태 제안이 따라 바뀐다(다시 그리지 않고 그 자리만)
      'cs-kind': function (el) {
        cs.kind = el.getAttribute('data-k');
        var box = el.closest('.ad-cs');
        if (!box) return;
        Array.prototype.forEach.call(box.querySelectorAll('[data-act="cs-kind"]'), function (b) { b.setAttribute('aria-pressed', String(b === el)); });
        var l = AA.leads.get(box.getAttribute('data-id'));
        var sug = box.querySelector('[data-cs-sug]');
        if (sug && l) sug.innerHTML = suggestHtml(l, cs.kind);
        var nx = d.getElementById('cs-next-l');
        if (nx) nx.innerHTML = cs.kind === 'recall' ? '다시 연락할 날' : '다시 연락할 날 <small>선택</small>';
      },
      'cs-add': function (el) {
        var id = el.getAttribute('data-id'); var l = AA.leads.get(id);
        if (!l) return;
        var text = (d.getElementById('cs-text') || {}).value || '';
        var next = (d.getElementById('cs-next') || {}).value || '';
        if (cs.kind === 'recall' && !next) { AA.toast('다시 연락할 날을 골라 주세요'); var n = d.getElementById('cs-next'); if (n) n.focus(); return; }
        var chg = d.getElementById('cs-st');
        var to = chg && chg.checked ? SUGGEST[cs.kind] : '';
        el.disabled = true;
        AA.remote.admin('inqNote', { id: id, kind: cs.kind, text: text.slice(0, 500), next: next }).then(function (r) {
          l.notes = (l.notes || []).concat([r.note]);
          return to && to !== l.status ? AA.leads.setStatus(id, to).then(function () { return to; }) : '';
        }).then(function (to2) {
          AA.toast('통화 기록을 남겼습니다' + (to2 ? ' · 상태 ‘' + STATUS[to2] + '’' : ''));
          var t = d.getElementById('cs-text'); if (t) t.value = '';
          var nx = d.getElementById('cs-next'); if (nx) nx.value = '';
          refreshLead(id, '#cs-text');
          AA.refreshBadges();
          return AA.leads.loadAudits(id).then(function () { refreshLead(id, '#cs-text'); });
        }).catch(function (e) { el.disabled = false; fail(e); });
      },
      'cs-del': function (el) {
        var id = el.getAttribute('data-id'); var nid = +el.getAttribute('data-nid'); var l = AA.leads.get(id);
        if (!l) return;
        AA.confirm({ title: '이 통화 기록을 지울까요?', msg: '지운 기록은 되돌릴 수 없습니다. 지웠다는 사실은 처리 기록에 남습니다.', ok: '지우기', danger: true }).then(function (yes) {
          if (!yes) return;
          AA.remote.admin('inqNoteDel', { id: id, nid: nid }).then(function () {
            l.notes = (l.notes || []).filter(function (n) { return n.id !== nid; });
            AA.toast('통화 기록을 지웠습니다');
            refreshLead(id, '#cs-text');
            AA.refreshBadges();
            return AA.leads.loadAudits(id).then(function () { refreshLead(id, '#cs-text'); });
          }).catch(fail);
        });
      },
      'lead-del': function (el) {
        var id = el.getAttribute('data-id'); var l = AA.leads.get(id);
        if (!l) return;
        AA.confirm({ title: '이 신청을 지울까요?', msg: l.name + ' · ' + AA.fmt.dt(l.createdAt) + ' 신청과 메모·통화 기록·처리 기록이 서버에서 지워집니다. 되돌릴 수 없습니다.', ok: '지우기', danger: true }).then(function (yes) {
          if (!yes) return;
          AA.leads.remove(id).then(function () { AA.drawer.close(true); AA.toast('신청을 지웠습니다'); AA.rerender(); }, fail);
        });
      },
      'lead-nav': function (el) { openLead(el.getAttribute('data-id')); },
    },
  };
  // 대시보드에서 연 서랍도 같은 동작을 쓴다
  ['lead-set', 'lead-phone', 'lead-memo', 'cs-kind', 'cs-add', 'cs-del', 'lead-del', 'lead-nav'].forEach(function (k) { AA.views.dashboard.on[k] = AA.views.leads.on[k]; });
  var qT = 0;
  var revealed = {};
  var cs = { kind: 'call' };
  var NOTE_KIND = AA.leads.NOTE_KIND;
  var SUGGEST = { call: 'contacted', missed: 'contacted', recall: 'contacted', booked: 'done' };
  /** 결과 종류에 맞는 상태 제안(체크 상자). 이미 그 상태거나, 완료를 연락함으로 되돌리게 되면 묻지 않는다 */
  function suggestHtml(l, kind) {
    var to = SUGGEST[kind];
    if (!to || l.status === to || (l.status === 'done' && to === 'contacted')) return '<span class="ad-field__hint">상태는 그대로 둡니다(지금 ‘' + esc(STATUS[l.status]) + '’).</span>';
    return '<label class="ad-checkline"><input class="ad-check" type="checkbox" id="cs-st"' + (l.status === 'spam' ? '' : ' checked') + '> 상태도 ‘' + esc(STATUS[to]) + '’(으)로 바꾸기</label>';
  }
  var AUDIT_T = {
    inqStatus: function (a) { return '‘' + String(a.note || '').split(' ').slice(1).join(' ') + '’(으)로 바꿈'; },
    inqMemo: function () { return '메모 저장'; },
    inqPhone: function () { return '연락처 열람'; },
    inqNote: function (a) { return '통화 기록 · ' + String(a.note || '').split(' ').slice(1).join(' '); },
    inqNoteDel: function () { return '통화 기록 지움'; },
  };
  function csHtml(l) {
    var notes = (l.notes || []).slice().reverse();
    var today = AA.kst().ymd;
    return '<div class="ad-cs" data-id="' + esc(l.id) + '"><p class="ad-block-t">통화 기록</p>' +
      '<div class="ad-seg ad-cs__kinds" role="group" aria-label="통화 결과">' + ['call', 'missed', 'recall', 'booked'].map(function (k) {
        return '<button class="ad-seg__b" type="button" data-act="cs-kind" data-k="' + k + '" aria-pressed="' + (cs.kind === k) + '">' + esc(NOTE_KIND[k]) + '</button>';
      }).join('') + '</div>' +
      '<div class="ad-cs__form"><label class="ad-field ad-cs__text"><span class="ad-field__label">내용</span><textarea class="ad-textarea" id="cs-text" rows="2" maxlength="500" placeholder="예: 임플란트 상담 원함, 토요일 오전 가능(환자에게 보이지 않습니다)"></textarea></label>' +
      '<label class="ad-field ad-cs__next"><span class="ad-field__label" id="cs-next-l">' + (cs.kind === 'recall' ? '다시 연락할 날' : '다시 연락할 날 <small>선택</small>') + '</span><input class="ad-input" type="date" id="cs-next" min="' + esc(today) + '" aria-labelledby="cs-next-l"></label></div>' +
      '<div class="ad-cs__foot"><span data-cs-sug>' + suggestHtml(l, cs.kind) + '</span><button class="ad-btn ad-btn--ink ad-btn--sm" type="button" data-act="cs-add" data-id="' + esc(l.id) + '">기록 남기기</button></div>' +
      (notes.length ? '<ol class="ad-cs__list">' + notes.map(function (n) {
        var due = n.next && n.next <= today && (l.status === 'new' || l.status === 'contacted') && n === notes[0];
        return '<li class="ad-cs__item"><p class="ad-cs__meta"><span class="ad-badge' + (n.kind === 'booked' ? ' ad-badge--done' : n.kind === 'missed' ? ' ad-badge--spam' : n.kind === 'recall' ? ' ad-badge--contacted' : '') + '">' + esc(NOTE_KIND[n.kind] || n.kind) + '</span>' +
          '<time class="tnum" datetime="' + esc(n.at) + '">' + esc(AA.fmt.dt(n.at)) + '</time><span class="muted">' + esc(n.by || '') + '</span>' +
          '<button class="ad-linkbtn ad-cs__del" type="button" data-act="cs-del" data-id="' + esc(l.id) + '" data-nid="' + esc(n.id) + '" aria-label="' + esc(AA.fmt.dt(n.at) + ' 통화 기록 지우기') + '">지우기</button></p>' +
          (n.text ? '<p class="ad-cs__t">' + esc(n.text) + '</p>' : '') +
          (n.next ? '<p class="ad-cs__next' + (due ? ' is-due' : '') + '">' + icon('clock') + '다시 연락할 날 ' + esc(AA.fmt.date(n.next)) + (due ? ' · 오늘 할 일' : '') + '</p>' : '') + '</li>';
      }).join('') + '</ol>' : '<p class="muted ad-cs__none">아직 남긴 통화 기록이 없습니다.</p>') + '</div>';
  }
  function leadBody(l) {
    var sc = AA.leads.sc(l.selfcheckResult);
    var from = AA.leads.from(l);
    var canReveal = l.phoneDigits.length >= 9;
    var shown = revealed[l.id] && canReveal;
    var phoneStr = shown ? l.phone : AA.maskPhone(l.phoneDigits);
    var audits = AA.leads.audits[l.id];
    var hist = [{ at: l.createdAt, t: '신청 접수 · 홈페이지' + (l.test ? '(시험 접수 화면)' : '') }]
      .concat((audits || []).filter(function (a) { return AUDIT_T[a.action]; }).map(function (a) { return { at: a.at, t: AUDIT_T[a.action](a) + ' · ' + (a.actor || '') }; }))
      .sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
    var u = l.utm || {};
    return '<div class="ad-lead__top">' + statusBadge(l.status) + (l.test ? '<span class="ad-badge ad-badge--example">시험 신청</span>' : '') +
      '<span class="muted tnum">' + esc(AA.fmt.dt(l.createdAt)) + ' · ' + esc(AA.fmt.rel(l.createdAt)) + '</span></div>' +
      '<div><p class="ad-block-t">연락처</p><p class="ad-phone"><span class="ad-phone__no">' + esc(phoneStr || '—') + '</span>' +
      (canReveal && !shown ? '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-phone" data-id="' + esc(l.id) + '">' + icon('eye') + '번호 보기</button>' : '') +
      (shown ? '<a class="ad-btn ad-btn--ink ad-btn--sm" href="tel:' + esc(l.phoneDigits) + '">' + icon('phone') + '전화 걸기</a>' : '') + '</p>' +
      '<p class="ad-field__hint">' + (shown ? '번호를 열어 본 기록이 남았습니다.' : '번호를 열면 열람 기록이 남습니다.') + (l.contactTime ? ' 희망 연락 시간: ' + esc(l.contactTime) : '') + '</p></div>' +
      csHtml(l) +
      '<div><p class="ad-block-t">상태 바꾸기</p><div class="ad-statusbar" role="group" aria-label="처리 상태">' + STATUS_ORDER.map(function (s) {
        return '<button type="button" aria-pressed="' + (l.status === s) + '" data-act="lead-set" data-id="' + esc(l.id) + '" data-s="' + s + '">' + esc(STATUS[s]) + '</button>';
      }).join('') + '</div></div>' +
      '<dl class="ad-dl"><div><dt>이름</dt><dd>' + esc(l.name) + '</dd></div><div><dt>진료 분야</dt><dd>' + esc(l.subject === '미정' ? '잘 모르겠어요' : l.subject || '선택 안 함') + '</dd></div>' +
      '<div><dt>신청 위치</dt><dd>' + esc(AA.leads.where(l)) + '</dd></div><div><dt>들어온 길</dt><dd>' + esc(from.label) + (from.ai ? ' <span class="ad-badge ad-badge--ink">AI 검색</span>' : '') + '</dd></div>' +
      (u.utm_source ? '<div><dt>홍보 링크 값</dt><dd class="t-cell-sm">' + esc([u.utm_source, u.utm_medium, u.utm_campaign, u.utm_content].filter(Boolean).join(' · ')) + '</dd></div>' : '') +
      '<div><dt>신청 번호</dt><dd class="tnum">' + esc(l.id) + '</dd></div></dl>' +
      '<div><p class="ad-block-t">문의 내용</p>' + (l.message ? '<p class="ad-quote">' + esc(l.message) + '</p>' : '<p class="muted">적지 않았습니다.</p>') + '</div>' +
      (sc ? '<div><p class="ad-block-t">2분 자가진단 결과</p><div class="ad-sc-card"><p class="ad-sc-card__head">' + (sc.area ? '<span class="ad-sc-card__area">' + esc(sc.area) + '</span>' : '') + lvlHtml(sc) + (sc.age ? '<span class="muted">' + esc(sc.age) + '</span>' : '') + '</p><p class="muted" style="font-size:14px">' + esc(sc.text) + '</p>' +
        '<p class="ad-field__hint" style="margin-top:6px">자가진단은 진단이 아닙니다. 통화할 때 불편한 곳을 먼저 여쭤보는 데 참고하세요.</p></div></div>' : '') +
      '<div><label class="ad-block-t" for="lead-memo" style="display:block">병원 메모</label><textarea class="ad-textarea" id="lead-memo" rows="3" maxlength="1000" placeholder="늘 보이는 한 칸 메모(환자에게 보이지 않습니다)">' + esc(l.memo) + '</textarea>' +
      '<p style="margin-top:8px"><button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-memo" data-id="' + esc(l.id) + '">메모 저장</button></p></div>' +
      '<div><p class="ad-block-t">처리 기록</p><ol class="ad-timeline">' + hist.map(function (h) { return '<li><time datetime="' + esc(h.at) + '">' + esc(AA.fmt.dt(h.at)) + '</time>' + esc(h.t) + '</li>'; }).join('') + '</ol>' +
      (audits ? '' : '<p class="ad-field__hint">처리 기록을 불러오는 중…</p>') + '</div>' +
      '<div><p class="ad-block-t">신청 지우기</p><p class="ad-field__hint" style="margin-bottom:8px">' + (l.test ? '시험 신청은 확인한 뒤 지워 주세요.' : '보관 기간이 지났거나 신청인이 삭제를 요청한 경우에 지웁니다.') + ' 지우면 되돌릴 수 없습니다.</p>' +
      '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-del" data-id="' + esc(l.id) + '">이 신청 지우기</button></div>';
  }
  function leadFoot(l) {
    var list = filtered(AA.leads.all());
    var i = list.map(function (x) { return x.id; }).indexOf(l.id);
    var prev = i > 0 ? list[i - 1] : null;
    var next = i > -1 && i < list.length - 1 ? list[i + 1] : null;
    return '<span class="ad-savebar__msg">' + (i > -1 ? (i + 1) + ' / ' + list.length : '') + '</span>' +
      '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-nav" data-id="' + esc(prev ? prev.id : '') + '"' + (prev ? '' : ' disabled') + '>이전 신청</button>' +
      '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" data-act="lead-nav" data-id="' + esc(next ? next.id : '') + '"' + (next ? '' : ' disabled') + '>다음 신청</button>' +
      '<button class="ad-btn ad-btn--ink ad-btn--sm" type="button" data-act="drawer-close">닫기</button>';
  }
  function openLead(id) {
    var l = AA.leads.get(id);
    if (!l) { AA.toast('신청을 찾을 수 없습니다'); return; }
    cs.kind = l.status === 'new' ? 'call' : 'recall';
    AA.drawer.open({ eyebrow: '상담 신청 · ' + AA.fmt.date(l.createdAt), title: l.name + ' · ' + (l.subject === '미정' ? '잘 모르겠어요' : l.subject || '분야 미선택'), html: leadBody(l), foot: leadFoot(l), onClose: function () { AA.rerender(); } });
    AA.leads.loadAudits(id).then(function () { refreshLead(id); }, function (e) { if (e && e.message === 'login') fail(e); });
  }
  AA.openLead = openLead;
  /** 열린 서랍만 새로 그린다. focusSel = 누른 버튼이 사라질 때(번호 보기 → 전화 걸기) 대신 포커스를 줄 곳 */
  function refreshLead(id, focusSel) {
    var l = AA.leads.get(id);
    if (!l || !AA.drawer.el) return;
    var ta = d.getElementById('lead-memo');
    var typed = ta && ta.value !== l.memo ? ta.value : null; // 쓰던 메모는 다시 그려도 지우지 않는다
    var ct = d.getElementById('cs-text'); var ctv = ct ? ct.value : '';
    var cn = d.getElementById('cs-next'); var cnv = cn ? cn.value : '';
    AA.drawer.setBody(leadBody(l), focusSel);
    if (typed != null) { var ta2 = d.getElementById('lead-memo'); if (ta2) ta2.value = typed; }
    var ct2 = d.getElementById('cs-text'); if (ct2 && ctv) ct2.value = ctv;
    var cn2 = d.getElementById('cs-next'); if (cn2 && cnv) cn2.value = cnv;
    AA.drawer.setFoot(leadFoot(l));
    AA.refreshBadges();
  }
})();
