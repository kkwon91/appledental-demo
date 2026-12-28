/* 관리자 — 분석: 자가진단 통계 · 방문(검색·유입의 '방문' 탭)
   숫자는 모두 사이트 운영 서버가 세어 준 실제 기록이다(remote.admin('evStats') — 홈페이지의 06-ops-track.js 가 보낸 것).
   지어낸 예시 숫자는 쓰지 않는다. 기록이 없으면 0 과 '아직 기록이 없습니다'를 보여 준다.
   시안 주소에서는 홈페이지가 기록을 보내지 않는다 — 실제 주소로 옮긴 날부터 쌓인다(화면 위에 그렇게 적는다).
   이름·연락처는 이 통계에 없다. 자가진단 기록은 방문 번호 없이 따로 받아, 어느 방문·어느 신청과도 이어지지 않는다. */
(function () {
  'use strict';
  var w = window;
  var d = document;
  var AA = w.AA;
  var esc = AA.esc;
  var LV = ['normal', 'mild', 'caution', 'urgent'];
  var LV_KO = { normal: '정상 범위', mild: '경미', caution: '주의', urgent: '진료 권장' };
  var DEMO = !!(w.AA_OPS && w.AA_OPS.demo);
  var DAYS = [7, 30, 90];

  // ── 서버 요약 불러오기(기간마다 1분 기억) ──────────────────────────────────────────
  AA.stats = {
    cache: {},      // 기간 → { t, v }
    state: {},      // 기간 → 'loading' | 'ok' | 'error'
    get: function (n) { var c = this.cache[n]; return c ? c.v : null; },
    load: function (n, force) {
      var self = this;
      var c = self.cache[n];
      if (!force && c && Date.now() - c.t < 60000) return;
      if (self.state[n] === 'loading' || (!force && self.state[n] === 'error')) return;
      self.state[n] = 'loading';
      AA.remote.admin('evStats', { days: n }).then(function (r) {
        self.cache[n] = { t: Date.now(), v: r };
        self.state[n] = 'ok';
      }, function (e) {
        if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
        self.state[n] = 'error';
      }).then(function () {
        var on = AA.route && (AA.route.name === 'selfcheck' || AA.route.name === 'monitor' || AA.route.name === 'dashboard' || AA.route.name === 'promo');
        if (on && AA.session.on()) AA.rerender();
      });
    },
    clear: function () { this.cache = {}; this.state = {}; },
  };

  function dates(n) { var out = []; for (var i = n - 1; i >= 0; i--) out.push(AA.addDays(AA.REF, -i)); return out; }
  var NOT_YET = '미측정';
  /** 시안 주소에서는 방문을 재지 않으므로 0 을 '미측정'으로 바꿔 보인다 */
  function seenN(n) { return DEMO && !n ? NOT_YET : AA.num(n); }
  function kpi(label, v, unit, sub) { if (v === NOT_YET) return '<div class="ad-kpi"><p class="ad-kpi__label">' + esc(label) + '</p><p class="ad-kpi__value ad-kpi__value--un"><span class="ad-badge ad-badge--plain">' + NOT_YET + '</span></p><p class="ad-kpi__sub">' + esc(sub) + '</p></div>'; return '<div class="ad-kpi"><p class="ad-kpi__label">' + esc(label) + '</p><p class="ad-kpi__value">' + esc(v) + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</p><p class="ad-kpi__sub">' + esc(sub) + '</p></div>'; }
  function seg(act, n, cur) { return '<button class="ad-seg__b" type="button" aria-pressed="' + (cur === n) + '" data-act="' + act + '" data-v="' + n + '">최근 ' + n + '일</button>'; }
  function filters(act, n) {
    return '<div class="ad-filters" style="margin-top:14px"><div class="ad-field ad-field--auto"><span class="ad-field__label">기간</span><div class="ad-seg" role="group" aria-label="기간">' +
      DAYS.map(function (x) { return seg(act, x, n); }).join('') + '</div></div>' +
      '<p class="ad-count" style="margin-left:auto;align-self:center">' + esc(AA.fmt.dot(AA.addDays(AA.REF, -(n - 1))) + ' ~ ' + AA.fmt.dot(AA.REF)) + '</p></div>';
  }
  /** 화면 위 안내 — 시안 주소에서는 기록을 모으지 않는다는 것, 무엇을 모으는지 */
  function note(what) {
    return '<div class="ad-note ad-note--example" style="margin-top:14px"><span class="ad-dot" aria-hidden="true"></span><span>' +
      (DEMO ? '<span class="ad-note__t">지금은 시안 주소라 기록을 모으지 않습니다.</span> 홈페이지를 실제 주소로 옮긴 날부터 이 화면에 숫자가 쌓입니다. ' : '') +
      esc(what) + '</span></div>';
  }
  function waiting(n, name) {
    var st = AA.stats.state[n];
    if (st === 'error') return '<div class="ad-note ad-note--warn" style="margin-top:14px"><span>' + AA.icon('warn') + '</span><span><span class="ad-note__t">기록을 불러오지 못했습니다.</span> 인터넷 연결을 확인한 뒤 <button class="ad-linkbtn" type="button" data-act="' + name + '-reload">다시 불러오기</button>를 눌러 주세요.</span></div>';
    return '<p class="ad-loading">기록을 불러오는 중…</p>';
  }
  function emptyCard(title, t, s) {
    return '<section class="ad-card ad-sec"><div class="ad-card__head"><h2 class="ad-card__title">' + esc(title) + '</h2></div>' + AA.emptyHtml(t, s) + '</section>';
  }

  // ════════════════════════════════════════════════════════════════════════
  // 자가진단 통계
  // ════════════════════════════════════════════════════════════════════════
  var su = { n: 30 };
  AA.views.selfcheck = {
    render: function () {
      var S = AA.seed.selfcheck || {};
      var n = su.n;
      AA.stats.load(n);
      var head = AA.head({ no: AA.no('selfcheck'), eyebrow: '분석', title: '자가진단 통계',
        lead: '2분 치아 자가진단을 몇 번 시작하고 마쳤는지, 어떤 결과가 나왔고 상담 신청까지 이어졌는지 봅니다.',
        actions: AA.siteLink('/self-check/', '자가진단 해 보기') }) +
        note('자가진단은 이름·연락처를 받지 않습니다. 고른 곳·결과 단계·연령대만 횟수로 세며, 어느 방문자인지와 이어지지 않습니다.') + filters('sc-n', n);
      var R = AA.stats.get(n);
      if (!R) return head + waiting(n, 'sc');
      var sc = R.sc || {};
      var days = dates(n).map(function (date) { var x = (sc.daily || {})[date] || {}; return { date: date, starts: x.s || 0, completes: x.c || 0, q: x.q || 0, rp: x.rp || 0 }; });
      var starts = AA.sum(days, function (x) { return x.starts; });
      var completes = AA.sum(days, function (x) { return x.completes; });
      var al = sc.al || {};
      var lv = LV.map(function (id, j) { return { id: id, label: LV_KO[id], n: AA.sum(Object.keys(al), function (k) { return (al[k] || [])[j] || 0; }) }; });
      var areas = (S.areas || []).map(function (a) { var p = al[a.id] || [0, 0, 0, 0]; return { label: a.label, parts: [0, 1, 2, 3].map(function (j) { return p[j] || 0; }) }; })
        .sort(function (a, b) { return AA.sum(b.parts) - AA.sum(a.parts); });
      var ages = (S.ages || []).map(function (a) { return { label: a.label, value: (sc.age || {})[a.id] || 0 }; });
      var reds = (S.redFlags || []).map(function (r) { return { label: r.label, value: (sc.red || {})[r.id] || 0 }; }).sort(function (a, b) { return b.value - a.value; });
      var redTotal = AA.sum(reds, function (x) { return x.value; });
      var leads = AA.leads.all().filter(function (l) { return !l.test && l.status !== 'spam' && l.selfcheckResult && AA.inLast(l.createdAt, n); });
      var urgentLeads = leads.filter(function (l) { var s = AA.leads.sc(l.selfcheckResult); return s && s.level === 'urgent'; }).length;
      var ord = AA.chart.colors().ord;
      // ── 자가진단 → 진료 연결(같은 기간의 수를 나란히: 진단 기록은 방문자와 이어지지 않으므로 사람 단위로 잇지 않는다) ──
      var hasNote = function (l, kinds) { return (l.notes || []).some(function (x) { return kinds.indexOf(x.kind) > -1; }); };
      var reachedL = leads.filter(function (l) { return l.status === 'contacted' || l.status === 'done' || hasNote(l, ['call', 'booked']); }).length;
      var bookedL = leads.filter(function (l) { return l.status === 'done' || hasNote(l, ['booked']); }).length;
      var qN = AA.sum(days, function (x) { return x.q; });
      var rpN = AA.sum(days, function (x) { return x.rp; });
      var link = '<section class="ad-card ad-sec" aria-labelledby="sc-link-t"><div class="ad-card__head"><div><h2 class="ad-card__title" id="sc-link-t">자가진단에서 진료까지</h2>' +
        '<p class="ad-card__sub">최근 ' + n + '일 · 자가진단 기록은 누구인지 모르게 세므로, 사람마다 이어 보지 않고 같은 기간의 수를 나란히 놓았습니다</p></div></div>' +
        funnelHtml([
          { k: '결과까지 본 사람', s: '자가진단을 끝까지 마친 수(10분 안에 다시 한 것은 한 사람으로)', v: completes },
          { k: '결과를 붙인 상담 신청', s: '신청서에 자가진단 결과를 담아 보낸 신청(시험·스팸 제외)', v: leads.length },
          { k: '연락이 닿음', s: '상태가 연락함·완료이거나 ‘통화함·예약 완료’ 통화 기록이 있는 신청', v: reachedL },
          { k: '예약 완료', s: '‘예약 완료’ 통화 기록이 있거나 상태가 완료인 신청', v: bookedL },
        ]) +
        '<p class="ad-card__foot">따로 센 진단: 시작하고 30초 안에 끝난 진단 ' + AA.num(qN) + '회(시험으로 보고 위 수에서 뺐습니다) · 같은 브라우저가 10분 안에 다시 한 진단 ' + AA.num(rpN) + '회(한 사람으로 셌습니다). 두 표시는 2026년 12월 15일 기록부터 붙습니다.</p></section>';
      var html = head +
        '<div class="ad-grid ad-grid--4 ad-sec">' +
        kpi('시작', seenN(starts), '회', '불편한 곳과 연령대를 고른 횟수') +
        kpi('완료', seenN(completes), '회', DEMO && !starts ? '실제 주소로 옮긴 날부터 잽니다' : '완료율 ' + AA.pct(completes, starts)) +
        kpi('상담 신청으로 이어짐', AA.num(leads.length), '건', '결과를 신청서에 담아 보낸 신청' + (urgentLeads ? ' · 진료 권장 ' + urgentLeads + '건' : '')) +
        kpi('바로 진료가 필요한 증상', seenN(redTotal), '회', '하나라도 고르면 결과가 ‘진료 권장’') + '</div>' + link;
      if (!starts && !completes) {
        return html + emptyCard('자가진단 기록', '아직 기록이 없습니다', DEMO ? '실제 주소로 옮긴 뒤 방문자가 자가진단을 시작하면 여기에 하루 완료 수·결과 단계·불편한 곳별 결과가 그려집니다.' : '방문자가 자가진단을 시작하면 여기에 하루 완료 수·결과 단계·불편한 곳별 결과가 그려집니다.');
      }
      var lvTotal = AA.sum(lv, function (x) { return x.n; });
      return html +
        '<div class="ad-grid ad-grid--2 ad-sec"><section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">하루 완료 수</h2><p class="ad-card__sub">막대에 마우스를 올리거나 화살표 키로 그날의 시작·완료를 봅니다</p></div></div>' +
        AA.chart.html({ type: 'columns', data: days.map(function (x) { return { label: AA.fmt.short(x.date), value: x.completes, tip: [AA.fmt.date(x.date), '완료 ' + x.completes + '회', '시작 ' + x.starts + '회'] }; }), hot: 'last', unit: '회', height: 200, ariaLabel: '하루 자가진단 완료 수' }) +
        AA.chart.table('하루 자가진단', ['날짜', '시작', '완료'], days.map(function (x) { return [AA.fmt.date(x.date), x.starts + '회', x.completes + '회']; }), [1, 2]) + '</section>' +
        '<section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">결과 4단계</h2><p class="ad-card__sub">완료 ' + AA.num(lvTotal) + '회 · 단계가 높을수록 진한 색</p></div></div>' +
        AA.chart.html({ type: 'hbars', data: lv.map(function (x, i) { return { label: x.label, value: x.n, color: ord[i], valueText: AA.num(x.n) + '회 · ' + AA.pct(x.n, lvTotal) }; }), rowH: 40, ariaLabel: '자가진단 결과 단계별 횟수' }) +
        AA.chart.table('결과 4단계', ['결과', '횟수'], lv.map(function (x) { return [x.label, x.n + '회']; }), [1]) + '</section></div>' +
        '<section class="ad-card ad-sec"><div class="ad-card__head"><div><h2 class="ad-card__title">불편한 곳별 결과</h2><p class="ad-card__sub">고른 곳마다 결과 단계 비율 · 오른쪽 숫자는 완료 수</p></div></div>' +
        AA.chart.html({ type: 'stack', rows: areas, names: LV.map(function (k) { return LV_KO[k]; }), totalUnit: '회', ariaLabel: '불편한 곳별 결과 단계 비율' }) +
        AA.chart.legend(LV.map(function (k, i) { return { label: LV_KO[k], color: ord[i] }; })) +
        AA.chart.table('불편한 곳별 결과', ['불편한 곳', '정상 범위', '경미', '주의', '진료 권장', '합계'], areas.map(function (a) { return [a.label].concat(a.parts.map(function (v) { return v + '회'; })).concat([AA.sum(a.parts) + '회']); }), [1, 2, 3, 4, 5]) + '</section>' +
        '<div class="ad-grid ad-grid--even ad-sec"><section class="ad-card"><div class="ad-card__head"><h2 class="ad-card__title">연령대</h2></div>' +
        AA.chart.html({ type: 'hbars', data: ages, unit: '회', ariaLabel: '연령대별 자가진단 완료' }) + AA.chart.table('연령대', ['연령대', '완료'], ages.map(function (x) { return [x.label, x.value + '회']; }), [1]) + '</section>' +
        '<section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">바로 진료가 필요한 증상</h2><p class="ad-card__sub">고른 사람에게는 점수와 상관없이 증상에 맞는 연락 안내가 먼저 보입니다</p></div></div>' +
        (redTotal ? AA.chart.html({ type: 'hbars', data: reds, unit: '회', ariaLabel: '바로 진료가 필요한 증상 선택 횟수' }) + AA.chart.table('바로 진료가 필요한 증상', ['증상', '선택'], reds.map(function (x) { return [x.label, x.value + '회']; }), [1]) : AA.emptyHtml('이 기간에 고른 증상이 없습니다')) + '</section></div>' +
        '<p class="ad-field__hint ad-sec">' + esc(S.reviewNote || '') + (S.reviewNote ? ' · ' : '') + '이 자가진단은 진단이 아닙니다. 문항·채점은 의료진 검수 뒤 바뀔 수 있습니다.</p>';
    },
    on: {
      'sc-n': function (el) { su.n = +el.getAttribute('data-v') || 30; AA.rerender(); },
      'sc-reload': function () { AA.stats.load(su.n, true); AA.rerender(); },
    },
  };

  // ════════════════════════════════════════════════════════════════════════
  // 방문(예전 이름 '전환 개선' — 2026-12-28 검색·유입의 탭으로 옮김)
  // ════════════════════════════════════════════════════════════════════════
  var SRC_KO = { direct: '직접 방문·즐겨찾기', naver: '네이버', google: '구글', daum: '다음', kakao: '카카오', meta: '인스타그램·페이스북', youtube: '유튜브', bing: '빙', ai: 'AI 검색(ChatGPT 등)', other: '다른 사이트' };
  var cu = { n: 30 };
  function funnelHtml(steps) {
    var ord = AA.chart.colors().ord;
    return '<div class="ad-funnel" role="list">' + steps.map(function (s, i) {
      var prev = i ? steps[i - 1].v : s.v;
      // 막대 길이는 첫 단계 기준(작은 수가 길게 보이지 않게) · 글자는 앞 단계 대비 비율
      var rate = steps[0].v ? Math.min(1, s.v / steps[0].v) : 0;
      return '<div class="ad-funnel__row" role="listitem"><span class="ad-funnel__k">' + esc(s.k) + '<small>' + esc(s.s) + '</small></span>' +
        '<span class="ad-funnel__track" aria-hidden="true"><span class="ad-funnel__fill" style="width:' + (s.v ? Math.max(1.5, rate * 100) : 0).toFixed(1) + '%;background:' + ord[Math.min(i, 3)] + '"></span></span>' +
        '<span class="ad-funnel__v">' + AA.num(s.v) + '<small>' + (i ? '앞 단계의 ' + AA.pct(s.v, prev) : '기준') + '</small></span></div>';
    }).join('') + '</div>';
  }
  // ── 페이지별 스크롤(방문 탭 안의 카드) ───────────────────────────────────────────────
  //   숫자는 운영 서버 depthStats(사이트 운영 서버 lib/depth.mjs — GrowthAX 스크롤 히트맵과 같은 규칙)가 센다. 화면은 그리기만 한다.
  //   왼쪽 그림 = 그 페이지를 관리자 안에 줄여 띄운 것(같은 주소라 그대로 열린다) 위에 10구간 색.
  //   PC 와 휴대폰은 문서 높이가 달라 한 그림에 섞지 않는다 — 기기를 하나 골라 그 너비로 띄운다.
  var sx = { path: '', dev: '' };
  var FRAME_W = { p: 1280, m: 390 };
  AA.depth = {
    cache: {}, state: {},
    key: function (n) { return n + '|' + sx.path + '|' + sx.dev; },
    get: function (n) { var c = this.cache[this.key(n)]; return c ? c.v : null; },
    load: function (n, force) {
      var self = this, k = self.key(n), c = self.cache[k];
      if (!force && c && Date.now() - c.t < 60000) return;
      if (self.state[k] === 'loading' || (!force && self.state[k] === 'error')) return;
      self.state[k] = 'loading';
      AA.remote.admin('depthStats', { days: n, path: sx.path, dev: sx.dev }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.err) || 'fail');
        self.cache[k] = { t: Date.now(), v: r };
        self.state[k] = 'ok';
        if (!sx.path && r.path) { sx.path = r.path; sx.dev = r.dev; self.cache[self.key(n)] = { t: Date.now(), v: r }; }
      }).catch(function (e) {
        if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
        self.state[k] = 'error';
      }).then(function () {
        if (AA.route && AA.route.name === 'monitor' && AA.session.on()) AA.rerender();
      });
    },
  };
  var pctT = function (v) { return v === null || v === undefined ? '—' : v + '%'; };
  var secT = function (ms) { return ms === null || ms === undefined ? '—' : ms >= 60000 ? Math.floor(ms / 60000) + '분 ' + Math.round((ms % 60000) / 1000) + '초' : (ms / 1000).toFixed(1) + '초'; };
  function heatBg(h) {
    if (h === null || h === undefined || Math.abs(h) < 0.05) return 'transparent';
    var a = (0.1 + 0.45 * Math.abs(h)).toFixed(2);
    return h > 0 ? 'rgba(10,120,176,' + a + ')' : 'rgba(163,52,31,' + a + ')';
  }
  function scrollCard(n) {
    var title = '<div class="ad-card__head"><div><h2 class="ad-card__title">페이지별 스크롤 · 어디까지 읽고 어디서 떠나나</h2>' +
      '<p class="ad-card__sub">페이지를 위에서 아래로 10구간으로 나눠, 그 높이까지 내려온 방문 · 거기서 멈추고 사이트를 떠난 방문 · 화면에 머문 시간을 봅니다</p></div></div>';
    AA.depth.load(n);
    var R = AA.depth.get(n), st = AA.depth.state[AA.depth.key(n)];
    if (!R) {
      return '<section class="ad-card ad-sec">' + title + (st === 'error'
        ? '<div class="ad-note ad-note--warn"><span>' + AA.icon('warn') + '</span><span><span class="ad-note__t">스크롤 기록을 불러오지 못했습니다.</span> <button class="ad-linkbtn" type="button" data-act="sx-reload">다시 불러오기</button></span></div>'
        : '<p class="ad-loading">스크롤 기록을 불러오는 중…</p>') + '</section>';
    }
    if (!R.pages.length) {
      return '<section class="ad-card ad-sec">' + title + AA.emptyHtml('아직 스크롤 기록이 없습니다', '방문자가 페이지를 떠날 때마다 그 페이지에서 어디까지 내려왔는지가 한 건씩 쌓입니다.' + (DEMO ? ' 시안 주소에서는 쌓지 않습니다.' : '')) + '</section>';
    }
    var D = R.detail || { measured: 0, slices: [] };
    var dev = R.dev === 'm' ? 'm' : 'p';
    var pageOpts = R.pages.slice();
    if (R.path && !pageOpts.some(function (x) { return x.p === R.path; })) pageOpts.unshift({ p: R.path, n: 0, pc: 0, m: 0 });
    var ctl = '<div class="ad-filters"><label class="ad-field"><span class="ad-field__label">페이지</span><select class="ad-select" data-change="sx-path">' +
      pageOpts.map(function (x) { return '<option value="' + esc(x.p) + '"' + (x.p === R.path ? ' selected' : '') + '>' + esc(AA.pageLabel(x.p)) + ' · PC ' + AA.num(x.pc) + ' · 휴대폰 ' + AA.num(x.m) + '</option>'; }).join('') + '</select></label>' +
      '<div class="ad-field ad-field--auto"><span class="ad-field__label">기기</span><div class="ad-seg" role="group" aria-label="기기">' +
      [['p', 'PC'], ['m', '휴대폰']].map(function (o) { return '<button class="ad-seg__b" type="button" aria-pressed="' + (dev === o[0]) + '" data-act="sx-dev" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<p class="ad-count" style="margin-left:auto;align-self:center">' + AA.siteLink(R.path, '이 페이지 열기') + '</p></div>';
    if (!D.measured) {
      return '<section class="ad-card ad-sec">' + title + ctl + AA.emptyHtml('이 기간에 ' + (dev === 'm' ? '휴대폰' : 'PC') + '으로 이 페이지를 본 기록이 없습니다', '다른 기기나 다른 페이지를 골라 보세요.') + '</section>';
    }
    var S = D.slices;
    var cliffI = D.cliff ? D.cliff.slice : -1;
    var kpis = '<div class="ad-sx-kpis">' +
      '<p><b>' + AA.num(D.measured) + '회</b><span>측정한 방문</span></p>' +
      '<p><b>' + pctT(D.end) + '</b><span>맨 아래(90~100%)까지 내려옴</span></p>' +
      '<p><b>' + pctT(D.leftSite) + '</b><span>이 페이지를 마지막으로 사이트를 떠남</span></p>' +
      '<p><b>' + secT(D.activeAvgMs) + '</b><span>평균 화면에 띄워 둔 시간</span></p></div>';
    var say;
    if (D.few) say = '<div class="ad-note ad-note--example"><span class="ad-dot" aria-hidden="true"></span><span>측정한 방문이 ' + AA.num(D.measured) + '회입니다. ' + AA.num(R.minVisits) + '회가 되기 전에는 참고로만 보세요 — 가장 많이 떠나는 높이를 짚지 않습니다.</span></div>';
    else if (D.cliff) say = '<div class="ad-note ad-note--warn"><span>' + AA.icon('warn') + '</span><span><span class="ad-note__t">' + S[cliffI].from + '~' + S[cliffI].to + '% 높이에서 멈추고 사이트를 떠난 방문이 ' + D.cliff.leavePct + '%입니다.</span> 이 페이지 다른 높이의 가운데값(' + D.cliff.median + '%)의 두 배를 넘습니다. 그 높이의 내용: <b data-sx-label="' + cliffI + '">—</b></span></div>';
    else say = '<p class="ad-field__hint">다른 높이보다 두 배 넘게 떠나는 곳은 없습니다.</p>';
    var bands = S.map(function (s, i) {
      return '<div class="ad-sx-band" style="top:' + (i * 10) + '%;height:10%;background:' + heatBg(s.heat) + '"><span>' + s.from + '%</span></div>';
    }).join('');
    var view = '<div class="ad-sx-view" data-sx-view><div class="ad-sx-page" data-sx-page>' +
      '<iframe data-sx-frame data-w="' + FRAME_W[dev] + '" src="' + esc(AA.siteHref(R.path)) + '" title="' + esc(AA.pageLabel(R.path)) + ' 미리보기" tabindex="-1" aria-hidden="true" style="width:' + FRAME_W[dev] + 'px"></iframe>' +
      '<div class="ad-sx-bands" aria-hidden="true">' + bands + '</div></div><p class="ad-sx-offmsg">미리보기를 열지 못했습니다. 높이별 숫자는 표로 보세요.</p></div>' +
      '<p class="ad-sx-legend"><span><i style="background:rgba(10,120,176,.5)"></i>오래 머문 곳</span><span><i style="background:rgba(163,52,31,.5)"></i>멈추고 떠난 곳</span><span>이 페이지 안에서 견준 색</span></p>';
    var table = '<div class="ad-table-wrap"><table class="ad-table ad-sx-table"><caption class="ad-sr">' + esc(AA.pageLabel(R.path)) + ' 높이별 스크롤</caption><thead><tr>' +
      '<th scope="col">높이</th><th scope="col">이 높이의 내용</th><th scope="col" class="num">도달</th><th scope="col" class="num">멈추고 떠남</th><th scope="col" class="num">다른 페이지로</th><th scope="col" class="num">머문 시간</th></tr></thead><tbody>' +
      S.map(function (s, i) {
        return '<tr' + (i === cliffI ? ' class="is-cliff"' : '') + '><th scope="row"><i class="ad-sx-sw" style="background:' + heatBg(s.heat) + '"></i>' + s.from + '~' + s.to + '%</th>' +
          '<td class="ad-sx-what" data-sx-label="' + i + '">—</td><td class="num">' + pctT(s.reachPct) + '</td>' +
          '<td class="num">' + (i === S.length - 1 ? '<span title="맨 아래에서 멈춘 건 끝까지 본 것이라 떠남으로 세지 않습니다">끝까지 봄</span>' : pctT(s.leavePct)) + '</td>' +
          '<td class="num">' + (i === S.length - 1 ? '—' : pctT(s.movePct)) + '</td><td class="num">' + secT(s.avgDwellMs) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="ad-field__hint" style="margin-top:10px">도달 = 그 높이까지 화면 아래 끝이 내려온 방문 · 멈추고 떠남 = 더 내려가지 않고 그대로 사이트를 나간 방문 · 다른 페이지로 = 더 내려가지 않고 메뉴·버튼으로 다른 페이지를 연 방문 · 머문 시간 = 그 높이가 화면에 보인 평균 시간(그 높이까지 온 방문 기준)</p>';
    return '<section class="ad-card ad-sec">' + title + ctl + kpis + say +
      '<div class="ad-sx ad-sx--' + dev + '"><div>' + view + '</div><div>' + table + '</div></div></section>';
  }
  // 미리보기 맞추기: 페이지를 기기 너비로 띄우고, 문서 높이 전체가 보이게 늘린 뒤 칸 너비에 맞춰 줄인다.
  //   첫 화면 높이는 홈페이지 CSS 가 clamp(…, 820px) 로 막아 두어 틀을 늘려도 커지지 않는다. 사진이 늦게 들어오면 다시 잰다.
  function sxFit(f) {
    var box = f.parentNode, view = box && box.parentNode;
    if (!box || !view || !d.body.contains(f)) return;
    var doc = null;
    try { doc = f.contentDocument; } catch (e) { doc = null; }
    if (!doc || !doc.documentElement || !doc.body) { view.classList.add('is-off'); return; }
    var W = +f.getAttribute('data-w') || 1280;
    var H = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight);
    var s = box.clientWidth / W;
    if (H !== f._sxH || s !== f._sxS) {
      f._sxH = H; f._sxS = s;
      f.style.height = H + 'px';
      f.style.transform = 'scale(' + s + ')';
      box.style.height = Math.round(H * s) + 'px';
    }
    sxLabels(doc, H);
    // 사진·글꼴이 늦게 들어와 페이지가 길어지면 다시 잰다(높이가 바뀔 때만 — 틀 높이는 페이지 높이를 바꾸지 않는다)
    var RO = doc.defaultView && doc.defaultView.ResizeObserver;
    if (RO && !f._sxRO) {
      var t = 0;
      f._sxRO = new RO(function () { clearTimeout(t); t = setTimeout(function () { sxFit(f); }, 250); });
      f._sxRO.observe(doc.body);
      // 미리보기 틀 안에서는 '화면에 가까워지면 불러오기' 사진이 끝내 안 들어온다 — 바로 불러오게 바꿔 실제 페이지 길이·모습으로 맞춘다
      Array.prototype.forEach.call(doc.querySelectorAll('img[loading="lazy"]'), function (im) { im.loading = 'eager'; });
    }
  }
  function sxLabels(doc, H) {
    var home = (sx.path || '/') === '/';
    var homeL = {};
    ((AA.seed.home || {}).sections || []).forEach(function (s) { homeL[s.id] = s.label; });
    var root = doc.querySelector('main') || doc.body;
    var nodes = root.querySelectorAll(home ? '[data-fb-section]' : 'h1, h2');
    var y0 = doc.defaultView ? doc.defaultView.pageYOffset || 0 : 0;
    var items = [];
    Array.prototype.forEach.call(nodes, function (el) {
      var r = el.getBoundingClientRect();
      if (!r.height) return;
      var t = home ? homeL[el.getAttribute('data-fb-section')] || el.getAttribute('data-fb-section') : el.textContent;
      t = String(t || '').replace(/\s+/g, ' ').trim();
      if (t) items.push({ top: r.top + y0, t: t.length > 26 ? t.slice(0, 25) + '…' : t });
    });
    items.sort(function (a, b) { return a.top - b.top; });
    Array.prototype.forEach.call(d.querySelectorAll('[data-sx-label]'), function (cell) {
      var i = +cell.getAttribute('data-sx-label'), a = H * i / 10, b = H * (i + 1) / 10;
      var inside = items.filter(function (x) { return x.top >= a && x.top < b; }).map(function (x) { return x.t; });
      var before = items.filter(function (x) { return x.top < a; }).pop();
      cell.textContent = inside.length ? inside.slice(0, 2).join(' · ') + (inside.length > 2 ? ' 외' : '') : before ? before.t + ' (이어서)' : '—';
    });
  }
  d.addEventListener('load', function (e) {
    var f = e.target;
    if (!f || !f.matches || !f.matches('iframe[data-sx-frame]')) return;
    sxFit(f);
    setTimeout(function () { sxFit(f); }, 1500);
    setTimeout(function () { sxFit(f); }, 4000);
  }, true);

  /** 검색·유입 › 방문 탭(js/views-monitor.js 가 부른다) */
  AA.visitPanel = function () {
      var n = cu.n;
      AA.stats.load(n);
      var head = note('방문 횟수와 누른 버튼만 셉니다. 이름·연락처와 신청서에 적은 내용은 이 통계에 들어오지 않습니다. 병원 직원의 방문을 빼려면 그 브라우저에서 홈페이지 주소 뒤에 ?gm=off 를 한 번 붙여 여세요.') + filters('cv-n', n);
      var R = AA.stats.get(n);
      if (!R) return head + waiting(n, 'cv');
      var D = R.daily || {};
      var rows = dates(n).map(function (date) { var x = D[date] || {}; return { date: date, visits: x.start || 0, mobile: x.start_m || 0, open: x.consult_open || 0, fstart: x.form_start || 0, done: x.form_submit || 0, call: x.call || 0, naver: x.naver || 0, kakao: x.kakao || 0 }; });
      var t = {};
      ['visits', 'mobile', 'open', 'fstart', 'done', 'call', 'naver', 'kakao'].forEach(function (k) { t[k] = AA.sum(rows, function (x) { return x[k]; }); });
      var tries = t.call + t.naver + t.kakao + t.open;
      var html = head +
        '<div class="ad-grid ad-grid--4 ad-sec">' +
        kpi('방문', seenN(t.visits), '회', DEMO && !t.visits ? '실제 주소로 옮긴 날부터 잽니다' : '모바일 ' + AA.pct(t.mobile, t.visits)) +
        kpi('상담 시도', seenN(tries), '회', '전화·네이버 예약·카카오톡·상담 신청서') +
        kpi('상담 신청 완료', seenN(t.done), '건', '방문 기록에 남은 신청(시험 신청 제외)') +
        kpi('방문 대비 신청', t.visits ? AA.pct(t.done, t.visits, 2) : DEMO ? NOT_YET : '—', '', t.visits ? '상담 시도까지는 ' + AA.pct(tries, t.visits, 1) : '방문이 생기면 계산합니다') + '</div>';
      if (!t.visits) {
        return html + emptyCard('방문 기록', '아직 기록이 없습니다', DEMO ? '실제 주소로 옮긴 뒤 방문이 생기면 여기에 홈 구간 도달·상담 신청 단계·들어온 곳·하루 방문이 그려집니다.' : '방문이 생기면 여기에 홈 구간 도달·상담 신청 단계·들어온 곳·하루 방문이 그려집니다.');
      }
      // 홈 구간 도달 — 첫 화면을 본 방문을 100 으로
      var S = R.sec || {};
      var base = S.hero || { p: 0, m: 0 };
      var secs = ((AA.seed.home || {}).sections || []).map(function (s) {
        var x = S[s.id] || { p: 0, m: 0 };
        var pc = function (a, b) { return b ? Math.min(100, Math.round((a / b) * 100)) : 0; };
        return { id: s.id, label: s.label, all: pc(x.p + x.m, base.p + base.m), pc: pc(x.p, base.p), mo: pc(x.m, base.m) };
      });
      var homeVisits = base.p + base.m;
      var drops = secs.map(function (s, i) { return { s: s, drop: i ? secs[i - 1].all - s.all : 0 }; });
      var big = drops.slice(2).sort(function (a, b) { return b.drop - a.drop; })[0];
      var reach = secs.map(function (s) { return { label: s.label, value: s.all, hot: !!(big && big.drop > 0 && s.id === big.s.id), valueText: s.all + '%', tip: [s.label, '전체 ' + s.all + '%', 'PC ' + s.pc + '% · 모바일 ' + s.mo + '%'] }; });
      var channels = [{ label: '전화 버튼', value: t.call }, { label: '네이버 예약·플레이스', value: t.naver }, { label: '카카오톡 채널', value: t.kakao }, { label: '상담 신청서 봄', value: t.open }]
        .sort(function (a, b) { return b.value - a.value; });
      if (channels[0].value) channels[0].hot = true;
      var src = Object.keys(R.src || {}).map(function (k) { return { label: SRC_KO[k] || '광고·링크(' + k + ')', value: R.src[k] }; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
      if (src[0]) src[0].hot = true;
      return html +
        '<div class="ad-grid ad-grid--2 ad-sec"><section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">홈 구간 도달</h2><p class="ad-card__sub">홈 첫 화면을 본 방문 ' + AA.num(homeVisits) + '회 가운데 그 구간까지 내려온 비율' + (big && big.drop > 0 ? ' · 파란색은 첫 화면 다음부터 가장 크게 줄어드는 곳' : '') + '</p></div></div>' +
        (homeVisits ? AA.chart.html({ type: 'hbars', data: reach, max: 100, rowH: 32, ariaLabel: '홈 구간별 도달 비율' }) +
          AA.chart.table('홈 구간 도달', ['구간', '전체', 'PC', '모바일'], secs.map(function (s) { return [s.label, s.all + '%', s.pc + '%', s.mo + '%']; }), [1, 2, 3]) : AA.emptyHtml('이 기간에 홈을 본 방문이 없습니다')) + '</section>' +
        '<div class="ad-stack"><section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">상담 신청 단계</h2><p class="ad-card__sub">방문 → 신청서 봄 → 쓰기 시작 → 신청 완료</p></div></div>' +
        funnelHtml([{ k: '방문', s: '홈페이지에 들어온 방문', v: t.visits }, { k: '신청서 봄', s: '상담 신청서가 화면에 보인 방문', v: t.open }, { k: '쓰기 시작', s: '신청서에 글자를 넣기 시작', v: t.fstart }, { k: '신청 완료', s: '서버에 저장된 신청', v: t.done }]) +
        '<p class="ad-field__hint" style="margin-top:10px">막대 = 앞 단계에서 넘어온 비율 · 방문 대비 신청 ' + AA.pct(t.done, t.visits, 2) + '</p></section>' +
        '<section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">상담 시도 경로</h2><p class="ad-card__sub">누른 횟수</p></div></div>' +
        AA.chart.html({ type: 'hbars', data: channels, unit: '회', rowH: 32, ariaLabel: '상담 시도 경로별 횟수' }) + AA.chart.table('상담 시도 경로', ['경로', '횟수'], channels.map(function (x) { return [x.label, x.value + '회']; }), [1]) + '</section></div></div>' +
        scrollCard(n) +
        '<div class="ad-grid ad-grid--2 ad-sec"><section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">하루 방문</h2><p class="ad-card__sub">막대에 마우스를 올리거나 화살표 키로 그날의 숫자를 봅니다</p></div></div>' +
        AA.chart.html({ type: 'columns', data: rows.map(function (x) { return { label: AA.fmt.short(x.date), value: x.visits, tip: [AA.fmt.date(x.date), '방문 ' + AA.num(x.visits) + '회', '신청서 봄 ' + x.open + ' · 신청 ' + x.done] }; }), hot: 'last', unit: '회', height: 200, ariaLabel: '하루 방문 수' }) +
        AA.chart.table('하루 방문', ['날짜', '방문', '신청서 봄', '쓰기 시작', '신청', '전화', '네이버', '카카오'], rows.map(function (x) { return [AA.fmt.date(x.date), AA.num(x.visits), x.open, x.fstart, x.done, x.call, x.naver, x.kakao]; }), [1, 2, 3, 4, 5, 6, 7]) + '</section>' +
        '<section class="ad-card"><div class="ad-card__head"><div><h2 class="ad-card__title">들어온 곳</h2><p class="ad-card__sub">방문이 시작될 때의 앞 사이트 또는 광고 표시</p></div></div>' +
        AA.chart.html({ type: 'hbars', data: src, unit: '회', rowH: 32, ariaLabel: '들어온 곳별 방문 수' }) + AA.chart.table('들어온 곳', ['들어온 곳', '방문'], src.map(function (x) { return [x.label, x.value + '회']; }), [1]) + '</section></div>';
  };
  AA.visitOn = {
      'cv-n': function (el) { cu.n = +el.getAttribute('data-v') || 30; AA.rerender(); },
      'cv-reload': function () { AA.stats.load(cu.n, true); AA.rerender(); },
      'sx-path': function (el) { sx.path = el.value || ''; sx.dev = ''; AA.rerender(); },
      'sx-dev': function (el) { sx.dev = el.getAttribute('data-v') === 'm' ? 'm' : 'p'; AA.rerender(); },
      'sx-reload': function () { AA.depth.load(cu.n, true); AA.rerender(); },
  };
})();
