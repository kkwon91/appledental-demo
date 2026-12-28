/* 관리자 — 검색·유입(모니터, 2026-12-28) · 외부 연동(그로스AX)
   주소: #/monitor(한눈에) · /visits(방문) · /answers(AI 답변) · /posts(글) · /check(점검·연동). 바깥 주소 admin/monitor/ 는 여기로 넘긴다.
   숫자가 나오는 곳: 방문 = 사이트 운영 서버 방문 기록(evStats·depthStats) · 상담 신청 = 서버 접수 목록 · 준비도 = 지금 열린 홈페이지 파일.
   재지 못한 칸은 0 이 아니라 '미측정'으로 두고, 무엇이 있어야 재는지 옆에 적는다. 지어낸 숫자는 넣지 않는다.
   시안 주소(AA_OPS.demo)에서는 홈페이지가 방문 기록을 보내지 않으므로 방문 칸도 모두 '미측정'이다. */
(function () {
  'use strict';
  var w = window;
  var AA = w.AA;
  var esc = AA.esc;
  var icon = AA.icon;
  var DEMO = !!(w.AA_OPS && w.AA_OPS.demo);
  var UN = '<span class="ad-badge ad-badge--plain">미측정</span>';
  var WAIT = '<span class="muted">불러오는 중…</span>';
  var FAIL = '<span class="muted">불러오지 못함</span>';

  function card(id, title, sub, body, more) {
    return '<section class="ad-card ad-sec" aria-labelledby="' + id + '"><div class="ad-card__head"><div><h2 class="ad-card__title" id="' + id + '">' + esc(title) + '</h2>' + (sub ? '<p class="ad-card__sub">' + esc(sub) + '</p>' : '') + '</div>' + (more || '') + '</div>' + body + '</section>';
  }
  function table(cap, cols, rows, empty) {
    return '<div class="ad-table-wrap"><table class="ad-table ad-table--cards"><caption class="ad-sr">' + esc(cap) + '</caption><thead><tr>' + cols.map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) { return '<tr class="no-check">' + r.map(function (c, i) { return '<td' + (i ? '' : ' class="cell-head"') + ' data-label="' + esc(cols[i]) + '">' + c + '</td>'; }).join('') + '</tr>'; }).join('')
        : '<tr class="no-check"><td colspan="' + cols.length + '">' + (empty || '') + '</td></tr>') + '</tbody></table></div>';
  }
  function sm(t) { return !t ? '' : '<span class="t-cell-sm">' + esc(t) + '</span>'; }
  function badge(ok, t, warn) { return '<span class="ad-badge ad-badge--' + (ok ? 'done' : warn ? 'flag' : 'spam') + '">' + (ok ? icon('check') : '') + esc(t) + '</span>'; }

  // ── 방문 숫자: 최근 7일과 그 앞 7일(14일 요약에서 7일 요약을 뺀다) ─────────────────────────
  var SEARCH = ['naver', 'google', 'daum', 'bing'];
  function srcSum(R, keys) { var s = (R && R.src) || {}; return keys.reduce(function (n, k) { return n + (s[k] || 0); }, 0); }
  function srcAll(R) { var s = (R && R.src) || {}; return Object.keys(s).reduce(function (n, k) { return n + s[k]; }, 0); }
  function dayVal(R, day, k) { return ((R && R.daily && R.daily[day]) || {})[k] || 0; }
  function span(from, to) { var out = []; for (var i = from; i >= to; i--) out.push(AA.addDays(AA.REF, -i)); return out; }
  function sumDays(R, days, k) { return AA.sum(days, function (x) { return dayVal(R, x, k); }); }
  function week() {
    AA.stats.load(7); AA.stats.load(14);
    var A = AA.stats.get(7); var B = AA.stats.get(14);
    if (!A || !B) return null;
    var now = span(6, 0); var before = span(13, 7);
    return { A: A, B: B, visits: sumDays(B, now, 'start'), visits0: sumDays(B, before, 'start'),
      search: srcSum(A, SEARCH), search0: Math.max(0, srcSum(B, SEARCH) - srcSum(A, SEARCH)) };
  }
  function realLeads() { return AA.leads.all().filter(function (l) { return !l.test && l.status !== 'spam'; }); }
  function leadsIn(list, from, to) { return list.filter(function (l) { var k = AA.kst(l.createdAt).ymd; return k >= from && k <= to; }).length; }
  function versus(a, b) {
    if (!b) return a ? '지난주 기록이 없어 견주지 않습니다' : '지난주에도 없었습니다';
    var p = Math.round((a - b) / b * 100);
    return '지난주 ' + AA.num(b) + ' · <span class="ad-delta ' + (p >= 0 ? 'ad-delta--up' : 'ad-delta--down') + '">' + (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '') + Math.abs(p) + '%</span>';
  }
  function box(label, v, unit, sub) {
    return '<div class="ad-kpi"><p class="ad-kpi__label">' + esc(label) + '</p>' + (v == null ? '<p class="ad-kpi__value ad-kpi__value--un">' + UN + '</p>' : '<p class="ad-kpi__value">' + esc(v) + '<small>' + esc(unit || '') + '</small></p>') + '<p class="ad-kpi__sub">' + sub + '</p></div>';
  }

  // ── 준비도: 지금 열린 홈페이지 파일을 읽어서 본다 ─────────────────────────────────────────
  var ae = { ready: null, state: '' };
  function readyLoad() {
    if (ae.state) return;
    ae.state = 'loading';
    var get = function (p) { return w.fetch('../' + p, { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : null; }, function () { return null; }); };
    Promise.all([get('robots.txt'), get('sitemap.xml'), get('llms.txt'), get('')]).then(function (v) {
      var robots = v[0]; var map = v[1]; var llms = v[2]; var home = v[3] || '';
      ae.ready = { at: new Date().toISOString(), robots: robots != null, blockAll: !!robots && /User-agent:\s*\*[\s\S]*?Disallow:\s*\/\s*(\n|$)/i.test(robots),
        sitemap: map != null, urls: map ? (map.match(/<loc>/g) || []).length : 0, llms: llms != null, llmsLen: llms ? llms.length : 0,
        ld: (home.match(/<script[^>]+application\/ld\+json/gi) || []).length, noindex: /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(home),
        canon: (home.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i) || [])[1] || '' };
      ae.state = 'ok';
    }).then(function () { if (AA.route && AA.route.name === 'monitor') AA.rerender(); });
  }

  // ── 한눈에 ────────────────────────────────────────────────────────────────────
  function look() {
    var W = DEMO ? null : week();
    var err = AA.stats.state[14] === 'error' || AA.stats.state[7] === 'error';
    var real = realLeads();
    var n1 = leadsIn(real, AA.addDays(AA.REF, -6), AA.REF); var n0 = leadsIn(real, AA.addDays(AA.REF, -13), AA.addDays(AA.REF, -7));
    var say;
    if (DEMO) say = '지금은 시안 주소라 방문을 재지 않습니다. 실제 주소로 옮긴 날부터 이 화면에 숫자가 쌓입니다.';
    else if (!W) say = err ? '방문 기록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.' : '방문 기록을 불러오는 중입니다.';
    else if (!W.visits0) say = '최근 7일 방문은 ' + AA.num(W.visits) + '회입니다. 견줄 지난주 기록은 아직 없습니다.';
    else { var p = Math.round((W.visits - W.visits0) / W.visits0 * 100); say = '최근 7일 방문은 ' + AA.num(W.visits) + '회로 지난주' + (p > 0 ? '보다 ' + p + '% 늘었습니다.' : p < 0 ? '보다 ' + Math.abs(p) + '% 줄었습니다.' : '와 같습니다.'); }
    var wait = AA.leads.all().filter(function (l) { return l.status === 'new'; }).length;
    var todo = wait ? '<a class="ad-linkbtn" href="#/leads?status=new">연락을 기다리는 상담 신청이 ' + wait + '건 있습니다</a>'
      : DEMO ? '실제 주소로 옮기는 날 구글·네이버·빙에 홈페이지를 등록해야 검색 색인을 잴 수 있습니다.'
        : ae.ready && (ae.ready.blockAll || ae.ready.noindex) ? '<a class="ad-linkbtn" href="#/monitor/check">검색 로봇을 막아 둔 설정이 남아 있습니다</a>' : '지금 바로 손볼 것은 없습니다.';
    var num4 = '<div class="ad-grid ad-grid--4 ad-sec">' +
      box('홈페이지 방문', W ? AA.num(W.visits) : null, '회', DEMO ? '시안 주소에서는 재지 않습니다' : W ? versus(W.visits, W.visits0) : err ? FAIL : WAIT) +
      box('검색으로 온 방문', W ? AA.num(W.search) : null, '회', DEMO ? '네이버·구글·다음·빙' : W ? versus(W.search, W.search0) : err ? FAIL : WAIT) +
      box('챗GPT 추천율', null, '', '환자 질문을 정해 정기로 물어봐야 잽니다') +
      box('상담 신청', AA.leads.loadedAt ? AA.num(n1) : null, '건', AA.leads.loadedAt ? versus(n1, n0) + ' · 시험·스팸 제외' : WAIT) + '</div>';
    var engines = table('AI 답에 병원이 나오는지', ['AI', '채택', '인용', '추천'], ['챗GPT', '제미나이', '퍼플렉시티', '네이버 AI 브리핑'].map(function (e) { return ['<b>' + esc(e) + '</b>', UN, UN, UN]; }));
    var trend;
    if (!W) trend = AA.emptyHtml(DEMO ? '아직 재지 않습니다' : err ? '불러오지 못했습니다' : '불러오는 중입니다', DEMO ? '실제 주소로 옮긴 날부터 하루 방문과 들어온 길이 여기에 그려집니다.' : '');
    else {
      var days = span(13, 0).map(function (x) { return { d: x, v: dayVal(W.B, x, 'start') }; });
      var all = srcAll(W.B); var nv = srcSum(W.B, ['naver']); var gg = srcSum(W.B, ['google']); var ai = srcSum(W.B, ['ai']); var di = srcSum(W.B, ['direct']);
      var ways = [['네이버', nv], ['구글', gg], ['AI 답변', ai], ['기타', Math.max(0, all - nv - gg - ai - di)], ['직접', di]];
      trend = '<div class="ad-grid ad-grid--2"><div>' + AA.chart.html({ type: 'columns', data: days.map(function (x) { return { label: AA.fmt.short(x.d), value: x.v, tip: [AA.fmt.date(x.d), '방문 ' + AA.num(x.v) + '회'] }; }), hot: 'last', unit: '회', height: 190, ariaLabel: '최근 14일 하루 방문' }) +
        AA.chart.table('하루 방문', ['날짜', '방문'], days.map(function (x) { return [AA.fmt.date(x.d), AA.num(x.v) + '회']; }), [1]) + '</div><div>' +
        AA.chart.html({ type: 'hbars', data: ways.map(function (x) { return { label: x[0], value: x[1] }; }), unit: '회', rowH: 34, ariaLabel: '들어온 길별 방문' }) +
        AA.chart.table('들어온 길', ['들어온 길', '방문'], ways.map(function (x) { return [x[0], AA.num(x[1]) + '회']; }), [1]) + '</div></div>';
    }
    return '<p class="ad-mon-say ad-sec">' + esc(say) + '</p>' + num4 +
      '<p class="ad-note ad-sec"><span>' + icon('info') + '</span><span><b>지금 볼 것</b> ' + todo + '</span></p>' +
      card('mo-day', '하루 방문', '최근 14일 · 오른쪽은 같은 기간 들어온 길', trend, '<a class="ad-arrow ad-card__more" href="#/monitor/visits">방문 자세히</a>') +
      card('mo-ai', 'AI 답에 병원이 나오는지', '채택 = 답을 만들 때 우리 글을 읽음 · 인용 = 출처로 링크가 붙음 · 추천 = 답에 병원 이름이 나옴', engines, '<a class="ad-arrow ad-card__more" href="#/monitor/answers">AI 답변 자세히</a>');
  }

  // ── AI 답변 ───────────────────────────────────────────────────────────────────
  function answers() {
    AA.stats.load(30);
    var R = DEMO ? null : AA.stats.get(30);
    var need = '물어볼 환자 질문을 병원과 정하고 정기 측정을 연결한 뒤';
    var steps = [
      ['검색', 'AI 가 답을 찾으며 우리 홈페이지를 검색 결과에서 만났는지', UN, need],
      ['채택', '그 가운데 우리 글을 읽고 답에 썼는지', UN, need],
      ['인용', '답의 출처 목록에 홈페이지 링크가 붙었는지', UN, need],
      ['추천', '답 글에 병원 이름이 나왔는지(링크가 없어도 셉니다)', UN, need],
      ['답에서 들어온 방문', '챗GPT·퍼플렉시티·제미나이 답의 링크를 눌러 들어온 방문, 최근 30일', DEMO ? UN : R ? '<b class="tnum">' + AA.num(srcSum(R, ['ai'])) + '</b>회' : AA.stats.state[30] === 'error' ? FAIL : WAIT, DEMO ? '실제 주소로 옮긴 날부터' : '링크를 누르지 않고 답만 읽은 경우는 셀 수 없습니다'],
      ['우리 대신 출처가 된 곳', '같은 질문의 답에 붙은 다른 홈페이지', UN, need],
    ].map(function (r) { return ['<b class="nw">' + esc(r[0]) + '</b>', sm(r[1]), r[2], sm(r[3])]; });
    var qs = (AA.seed.answers || []);
    var list = qs.slice(0, 20).map(function (a) { return ['<a class="ad-rowbtn" href="#/answers/' + esc(a.slug) + '">' + esc(a.q) + '</a>', esc(a.category || '—'), UN]; });
    return card('mo-st', '어디서 막히나', '검색 → 채택 → 인용 → 추천 네 단계', table('AI 답변 단계', ['단계', '무엇을 보나', '값', '언제부터 재나'], steps)) +
      card('mo-q', '질문별', '홈페이지에 답을 실어 둔 질문입니다' + (qs.length > 20 ? ' · ' + qs.length + '개 가운데 20개' : ''), table('질문별', ['질문', '분류', '막힌 단계'], list, AA.emptyHtml('실어 둔 질문이 없습니다')), '<a class="ad-arrow ad-card__more" href="#/answers">건강가이드</a>');
  }

  // ── 글 ───────────────────────────────────────────────────────────────────────
  var pop = { v: null, state: '' };
  function popLoad() {
    if (DEMO || pop.state) return;
    pop.state = 'loading';
    AA.remote.admin('depthStats', { days: 30, path: '', dev: '' }).then(function (r) { pop.v = (r && r.pages) || []; pop.state = 'ok'; }, function (e) {
      if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
      pop.state = 'error';
    }).then(function () { if (AA.route && AA.route.name === 'monitor') AA.rerender(); });
  }
  function posts() {
    popLoad(); readyLoad();
    var N = (AA.seed.news || {}); var boards = N.boards || []; var items = (N.items || []).filter(function (x) { return !x.internal; });
    var qs = (AA.seed.answers || []);
    var top = DEMO ? AA.emptyHtml('아직 재지 않습니다', '실제 주소로 옮긴 날부터 많이 읽은 쪽이 여기에 나옵니다.')
      : pop.state === 'error' ? AA.emptyHtml('불러오지 못했습니다', '잠시 뒤 다시 열어 주세요.')
        : !pop.v ? '<p class="ad-loading">불러오는 중…</p>'
          : table('많이 읽은 쪽', ['쪽', '읽은 방문', 'PC', '휴대폰'], pop.v.slice(0, 20).map(function (x) { return [AA.siteLink(x.p, AA.pageLabel(x.p)), '<b class="tnum">' + AA.num(x.n) + '</b>회', AA.num(x.pc), AA.num(x.m)]; }), AA.emptyHtml('최근 30일 기록이 없습니다'));
    var put = boards.map(function (b) { var L = items.filter(function (x) { return x.board === b.id; }); var last = L.map(function (x) { return x.date; }).sort().pop(); return [esc(b.name), '<b class="tnum">' + L.length + '</b>건', '<span class="tnum">' + (last ? esc(AA.fmt.dot(last)) : '—') + '</span>']; });
    if (qs.length) put.push(['건강가이드(질문 답)', '<b class="tnum">' + qs.length + '</b>건', '—']);
    var R = ae.ready;
    var why = DEMO ? '실제 주소로 옮기고 등록한 뒤' : '검색 등록과 숫자 연결 뒤';
    var found = [['사이트맵에 실은 쪽', R ? '<b class="tnum">' + AA.num(R.urls) + '</b>쪽' : WAIT, sm('홈페이지 파일을 지금 읽은 값')], ['구글이 담은 쪽', UN, sm(why + ' 구글 서치 콘솔에서')], ['네이버가 담은 쪽', UN, sm(why + ' 네이버 서치어드바이저에서')], ['빙이 담은 쪽', UN, sm(why + ' 빙 웹마스터 도구에서')]];
    return card('mo-top', '많이 읽은 쪽', '최근 30일 · 쪽을 떠날 때 남은 기록으로 셉니다', top) +
      '<div class="ad-grid ad-grid--even">' + card('mo-put', '실은 글', '지금 홈페이지에 올라간 글', table('실은 글', ['게시판', '글', '마지막 글'], put), '<a class="ad-arrow ad-card__more" href="#/news">블로그</a>') +
      card('mo-found', '검색 발견', '검색 회사가 우리 쪽을 얼마나 담았는지', table('검색 발견', ['무엇', '값', '어디서'], found)) + '</div>';
  }

  // ── 점검·연동 ─────────────────────────────────────────────────────────────────
  function check() {
    readyLoad(); AA.stats.load(7);
    var R = ae.ready;
    var W = AA.stats.get(7); var seen = W && Object.keys(W.daily || {}).length;
    var ready = R ? table('검색·AI 준비도', ['항목', '지금 상태', '설명'], [
      ['검색 로봇 허용', R.robots ? (R.blockAll ? badge(false, '모든 로봇을 막아 둠', true) : badge(true, '허용')) : badge(false, '파일 없음'), sm(R.blockAll && DEMO ? '시안 주소라 일부러 막았습니다. 실제 주소로 옮길 때 엽니다.' : '')],
      ['검색 등록 금지 표시', R.noindex ? badge(false, '붙어 있음', true) : badge(true, '없음'), sm(R.noindex && DEMO ? '시안 주소라 검색에 오르지 않게 했습니다.' : '')],
      ['사이트맵', R.sitemap ? badge(true, R.urls + '쪽') : badge(false, '파일 없음'), ''],
      ['AI 안내 파일(llms.txt)', R.llms ? badge(true, AA.num(R.llmsLen) + '자') : badge(false, '파일 없음'), ''],
      ['홈 구조화 데이터', R.ld ? badge(true, R.ld + '묶음') : badge(false, '없음'), sm('병원·의사·진료 정보를 AI가 읽는 형식으로 붙인 것')],
      ['대표 주소', R.canon ? '<code class="ad-code-in">' + esc(R.canon) + '</code>' : badge(false, '없음'), ''],
    ]) : '<p class="ad-loading">홈페이지 파일을 읽는 중…</p>';
    var feed = [
      ['방문 기록', '홈페이지 → 사이트 운영 서버', DEMO ? badge(false, '멈춤(시안 주소)') : !W ? WAIT : seen ? badge(true, '받는 중') : badge(false, '최근 7일 기록 없음'), DEMO ? '실제 주소로 옮긴 날부터' : seen ? AA.fmt.date(Object.keys(W.daily).sort().pop()) + '까지' : ''],
      ['상담 신청', '홈페이지 → 사이트 운영 서버', AA.leads.loadedAt ? badge(true, '받는 중') : WAIT, AA.leads.loadedAt ? AA.fmt.dt(new Date(AA.leads.loadedAt).toISOString()) + ' 확인' : ''],
      ['검색 색인·검색어', '구글 서치 콘솔 · 네이버 서치어드바이저', badge(false, '연결 전'), DEMO ? '실제 주소로 옮기고 등록한 뒤' : '등록하고 숫자를 연결한 뒤'],
      ['AI 답 측정', '그로스AX', badge(false, '연결 전'), '환자 질문을 정한 뒤'],
      ['고칠 것 제안', '그로스AX', badge(false, '연결 전'), '외부 연동을 연 뒤'],
    ].map(function (r) { return ['<b>' + esc(r[0]) + '</b>', sm(r[1]), r[2], sm(r[3])]; });
    return card('mo-ready', '검색·AI 준비도', '검색과 AI 로봇이 이 홈페이지를 읽을 수 있는지' + (R ? ' · ' + AA.fmt.dt(R.at) + '에 읽음' : ''), ready) +
      card('mo-feed', '받는 자료', '이 화면이 어디에서 무엇을 받는지', table('받는 자료', ['자료', '어디서', '상태', '언제'], feed), '<a class="ad-arrow ad-card__more" href="#/gx">외부 연동</a>');
  }
  function words() {
    return card('mo-word', '검색어별 유입', '어떤 말을 검색해 들어왔는지', table('검색어별 유입', ['어디서', '값', '언제부터 재나'], [['구글 검색어', UN, sm('실제 주소를 구글 서치 콘솔에 등록하고 숫자를 연결한 뒤')], ['네이버 검색어', UN, sm('실제 주소를 네이버 서치어드바이저에 등록한 뒤')]]));
  }

  var TABS = [['', '한눈에'], ['visits', '방문'], ['answers', 'AI 답변'], ['posts', '글'], ['check', '점검·연동']];
  AA.views.monitor = {
    render: function (r) {
      var t = String((r && r.param) || ''); if (!TABS.some(function (x) { return x[0] === t; })) t = '';
      var body = t === 'visits' ? AA.visitPanel() + words() : t === 'answers' ? answers() : t === 'posts' ? posts() : t === 'check' ? check() : look();
      return AA.head({ no: AA.no('monitor'), eyebrow: '분석', title: '검색·유입', lead: '방문자가 어디서 들어와 무엇을 읽었는지, 검색과 AI 답에 병원이 나오는지를 봅니다. 아직 잴 수 없는 칸은 ‘미측정’으로 둡니다.' }) +
        '<nav class="ad-tabs" aria-label="검색·유입 화면">' + TABS.map(function (x) { return '<a class="ad-tab" href="#/monitor' + (x[0] ? '/' + x[0] : '') + '"' + (x[0] === t ? ' aria-current="page"' : '') + '>' + esc(x[1]) + '</a>'; }).join('') + '</nav>' + body;
    },
    on: AA.visitOn,
  };

  // ════════════════════════════════════════════════════════════════════════
  // 외부 연동(그로스AX) — 통계 읽기 열쇠. 열쇠는 병원·운영 담당자가 이 화면에서 직접 만든다(원문은 만들 때 한 번만 보임).
  //   서버에 열쇠 기능(gxKeyList)이 올라가기 전에는 목록이 비어 있고 단추가 잠겨 있다 — 되는 것처럼 보이지 않게 그대로 적는다.
  // ════════════════════════════════════════════════════════════════════════
  var gx = { rows: null, state: '' };
  function gxLoad() {
    if (gx.state) return;
    gx.state = 'loading';
    AA.remote.admin('gxKeyList').then(function (r) { gx.rows = (r && r.keys) || []; gx.state = 'ok'; }, function (e) {
      if (e && e.message === 'login') { if (AA.sessionExpired) AA.sessionExpired(); return; }
      gx.state = 'none';
    }).then(function () { if (AA.route && AA.route.name === 'gx') AA.rerender(); });
  }
  AA.views.gx = {
    render: function () {
      gxLoad();
      var rows = (gx.rows || []).map(function (k, i) { return [String(i + 1), '<b>' + esc(k.name) + '</b>', '통계 읽기', badge(k.state === 'on', k.state === 'on' ? '쓰는 중' : '끔'), '<span class="tnum">' + (k.used ? esc(AA.fmt.dt(k.used)) : '—') + '</span>', '<span class="tnum">' + esc(AA.fmt.dt(k.at)) + '</span>']; });
      var closed = gx.state === 'none';
      return AA.head({ no: AA.no('gx'), eyebrow: '홈페이지 설정', title: '외부 연동(그로스AX)', lead: '그로스AX가 이 홈페이지의 방문·상담 수를 읽어 갈 때 쓰는 열쇠를 관리합니다. 읽기만 할 수 있고, 홈페이지를 고치지는 못합니다.' }) +
        (closed ? '<p class="ad-note ad-sec"><span>' + icon('info') + '</span><span><b>아직 열지 않았습니다.</b> 운영 서버에 통계를 내보내는 창구를 붙인 뒤 이 화면에서 열쇠를 만듭니다. 그 전에는 밖에서 아무 숫자도 읽어 갈 수 없습니다.</span></p>' : '') +
        card('gx-keys', '열쇠', '열쇠 글자는 만들 때 한 번만 보입니다', gx.state === 'loading' ? '<p class="ad-loading">불러오는 중…</p>' : table('열쇠', ['번호', '이름', '권한', '상태', '마지막 사용', '만든 날'], rows, AA.emptyHtml('만든 열쇠가 없습니다')),
          '<button class="ad-btn ad-btn--line ad-btn--sm" type="button" disabled>' + icon('plus') + '새 열쇠 만들기</button>') +
        card('gx-what', '무엇을 읽어 가나', '열쇠가 있어도 아래 숫자만 볼 수 있습니다', table('읽어 가는 숫자', ['숫자', '내용', '지금'], [
          ['<b>방문</b>', sm('날짜·쪽·들어온 길별 방문 수와 조회 수'), DEMO ? UN : badge(true, '모으는 중')],
          ['<b>상담 신청</b>', sm('날짜·상태별 건수'), badge(true, '모으는 중')],
          ['<b>예약 단추</b>', sm('전화·네이버 예약·카카오톡을 누른 수'), DEMO ? UN : badge(true, '모으는 중')],
          ['<b>검색 색인</b>', sm('검색 회사가 담은 쪽'), UN],
          ['<b>AI 답</b>', sm('질문을 물어본 수와 병원이 나온 수'), UN],
        ]) + '<p class="ad-field__hint" style="margin-top:10px">신청한 분의 이름·연락처·문의 내용·자가진단 결과는 나가지 않습니다.</p>') +
        card('gx-log', '그로스AX 변경 기록', '', AA.emptyHtml('그로스AX에서 바꾼 내용이 없습니다'));
    },
  };
})();
