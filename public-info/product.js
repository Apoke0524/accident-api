(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const flash = element => {
    element.getAnimations().forEach(animation => animation.cancel());
    if (!reducedMotion.matches) element.animate(
      [{opacity: .35, transform: 'translateY(5px)'}, {opacity: 1, transform: 'translateY(0)'}],
      {duration: 350, easing: 'ease-out'}
    );
  };

  const demo = document.querySelector('.map-demo');
  if (demo) {
    const routes = {
      fast: {name: '最快', title: '走得直接，也留意沿線資料。', detail: '沿線示意 · A1:1 · A2:2 · 通報:1'},
      safe: {name: '安全優先', title: '繞開示意點，多一種選擇。', detail: '沿線示意 · A1:0 · A2:0 · 通報:0'},
      balanced: {name: '平衡', title: '少經過一些點，兼顧時間。', detail: '沿線示意 · A1:0 · A2:1 · 通報:0'}
    };
    const buttons = [...demo.querySelectorAll('[data-route-choice]')];
    buttons.forEach(button => button.addEventListener('click', () => {
      const route = button.dataset.routeChoice;
      if (!Object.hasOwn(routes, route)) return;
      const selected = routes[route];
      // Rapid changes stop the previous trace before starting the newly chosen route.
      demo.querySelectorAll('.route-path').forEach(path => {
        path.getAnimations().forEach(animation => animation.cancel());
      });
      demo.dataset.route = route;
      buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      demo.querySelector('#route-demo-title').textContent = selected.title;
      demo.querySelector('#route-demo-detail').textContent = selected.detail;
      demo.querySelector('.demo-note').textContent = selected.name + ' · 所有標記與路線均為示意，非安全保證';
      const path = demo.querySelector('.route-' + route);
      if (!reducedMotion.matches) {
        const length = path.getTotalLength();
        path.animate(
          [{strokeDasharray: length + ' ' + length, strokeDashoffset: length},
            {strokeDasharray: length + ' ' + length, strokeDashoffset: 0}],
          {duration: 2400, easing: 'linear', iterations: 1}
        );
      }
      flash(demo.querySelector('.map-tip'));
    }));
    const layers = demo.querySelector('.map-layer-toggle');
    layers.addEventListener('click', () => {
      const visible = layers.getAttribute('aria-pressed') !== 'true';
      layers.setAttribute('aria-pressed', String(visible));
      demo.querySelector('.map-risk-points').classList.toggle('is-hidden', !visible);
    });
  }

  const navigationNext = document.querySelector('#navigationNext');
  if (navigationNext) {
    const steps = [
      {arrow: '↱', title: '前方 300 公尺右轉', detail: '路口轉向提示示意'},
      {arrow: '◇', title: '前方路段，留意道路狀況', detail: '沿線資料提醒示意'},
      {arrow: '↗', title: '已更新路線，繼續前往目的地', detail: '偏航重規劃提示示意'}
    ];
    let index = 0;
    navigationNext.addEventListener('click', () => {
      index = (index + 1) % steps.length;
      const step = steps[index];
      document.querySelector('#nav-demo-arrow').textContent = step.arrow;
      document.querySelector('#nav-demo-title').textContent = step.title;
      document.querySelector('#nav-demo-detail').textContent = step.detail;
      const progress = document.querySelector('.demo-progress');
      progress.setAttribute('aria-label', '導航示意進度 ' + (index + 1) + ' / ' + steps.length);
      [...progress.children].forEach((dot, i) => dot.classList.toggle('is-current', i === index));
      navigationNext.firstChild.textContent = index === 2 ? '重新體驗 ' : '看看下一個提醒 ';
      flash(document.querySelector('.voice-preview'));
    });
  }

  const community = document.querySelector('.community-demo');
  if (community) {
    const stages = {
      accepted: {label: '已受理', title: '已收到，開始確認現場狀況。', reply: '通報已受理；後續進度與公開回覆，都能回到通報紀錄查看。', visibility: '地圖顯示中'},
      processing: {label: '處理中', title: '處理有進展，回覆也跟得上。', reply: '示範回覆：已安排確認與處理，行經附近仍請留意現場標誌。', visibility: '地圖顯示中'},
      closed: {label: '已結案', title: '地圖上的提醒結束，紀錄留下。', reply: '此例通報已結案並從公開地圖隱藏；本人仍可查看通報內容與處理回覆。', visibility: '已從地圖隱藏'}
    };
    const buttons = [...community.querySelectorAll('[data-community-stage]')];
    buttons.forEach((button, index) => button.addEventListener('click', () => {
      const stage = button.dataset.communityStage;
      if (!Object.hasOwn(stages, stage)) return;
      const selected = stages[stage];
      community.dataset.stage = stage;
      buttons.forEach((item, i) => {
        item.setAttribute('aria-pressed', String(item === button));
        item.classList.toggle('is-current', i === index);
        item.classList.toggle('is-complete', i < index);
      });
      community.querySelector('#community-status').textContent = selected.label;
      community.querySelector('#community-reply-title').textContent = selected.title;
      community.querySelector('#community-reply-text').textContent = selected.reply;
      community.querySelector('#community-visibility').lastChild.textContent = selected.visibility;
    }));
  }

  const reportButton = document.querySelector('#reportDemoGenerate');
  if (reportButton) {
    const trips = {
      commute: {label: '日常通勤', distance: '8.4', minutes: '24', heading: '熟悉的路，也值得多一份準備。', advice: '通勤前比較沿線資料，保留充裕的出發時間；接近路口時，留意號誌與現場交通狀況。'},
      weekend: {label: '週末出遊', distance: '21.6', minutes: '52', heading: '走遠一點，也把準備多做一點。', advice: '較長的行程可先確認路線與油量，安排適當休息；遇到陌生路段時，以現場標誌與道路狀況為準。'}
    };
    let trip = 'commute';
    const choices = [...document.querySelectorAll('[data-trip]')];
    const insights = document.querySelector('#report-demo-insights');
    const status = document.querySelector('#report-demo-status');
    const resetReport = () => {
      const selected = trips[trip];
      document.querySelector('#report-demo-distance').textContent = selected.distance;
      document.querySelector('#report-demo-minutes').textContent = selected.minutes;
      document.querySelector('.preview-subtitle').textContent = selected.label + ' · 示意數據';
      document.querySelector('#report-demo-heading').textContent = '下一趟，多一份準備。';
      document.querySelector('#report-demo-advice').textContent = '出發前比較沿線資料，接近路口時留意現場狀況；讓每次回顧，成為下一次的準備。';
      insights.hidden = true;
      reportButton.setAttribute('aria-expanded', 'false');
      reportButton.firstChild.textContent = '展開報告示意 ';
      status.textContent = '已選擇' + selected.label + ' · 預先製作的範例，不會呼叫 AI 或寄信。';
      flash(document.querySelector('.report-metrics'));
    };
    choices.forEach(choice => choice.addEventListener('click', () => {
      if (!Object.hasOwn(trips, choice.dataset.trip)) return;
      trip = choice.dataset.trip;
      choices.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
      resetReport();
    }));
    reportButton.addEventListener('click', () => {
      if (!insights.hidden) { resetReport(); return; }
      const selected = trips[trip];
      document.querySelector('#report-demo-heading').textContent = selected.heading;
      document.querySelector('#report-demo-advice').textContent = selected.advice;
      document.querySelector('#report-demo-summary').textContent = selected.distance + ' 公里，記錄 ' + selected.minutes + ' 分鐘。';
      insights.hidden = false;
      reportButton.setAttribute('aria-expanded', 'true');
      reportButton.firstChild.textContent = '收合報告示意 ';
      status.textContent = selected.label + '的報告示意已展開，範例數據僅供展示。';
      flash(insights);
      if (window.matchMedia('(max-width: 760px)').matches) {
        document.querySelector('.report-preview').scrollIntoView({
          block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth'
        });
      }
    });
  }

  // Content stays visible without JavaScript and for reduced-motion preferences.
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        flash(entry.target);
        observer.unobserve(entry.target);
      });
    }, {threshold: .15});
    document.querySelectorAll('.feature, .journey-steps li').forEach(element => observer.observe(element));
  }
})();
