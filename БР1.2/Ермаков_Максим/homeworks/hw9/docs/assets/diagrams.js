document.addEventListener('DOMContentLoaded', async () => {
  const sources = [...document.querySelectorAll('pre > code.language-mermaid')];
  if (!sources.length || !window.mermaid) return;

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'neutral',
    flowchart: { nodeSpacing: 30, rankSpacing: 30, padding: 8, curve: 'linear' },
  });
  for (const [index, source] of sources.entries()) {
    const figure = document.createElement('figure');
    figure.className = 'api-diagram';
    try {
      const { svg } = await mermaid.render('architecture-' + index, source.textContent);
      figure.innerHTML = svg;
      source.parentElement.replaceWith(figure);
    } catch (error) {
      console.error('Ошибка отображения диаграммы Mermaid', error);
    }
  }
});
