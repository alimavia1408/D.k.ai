(function () {
  try {
    var pref = localStorage.getItem('dukaanai_theme_preference');
    var sysDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved =
      pref === 'dark' ? 'dark' : pref === 'system' ? (sysDark ? 'dark' : 'light') : 'light';
    if (resolved === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.style.colorScheme = 'dark';
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#0B1120');
    } else {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
