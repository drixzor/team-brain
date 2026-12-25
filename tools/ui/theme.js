try { var t = localStorage.getItem('tbTheme'); if (t && t !== 'system') document.documentElement.setAttribute('data-theme', t); } catch (e) {}
