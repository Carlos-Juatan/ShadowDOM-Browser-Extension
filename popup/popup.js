/**
 * Popup Script for ShadowDOM-Browser-Extension
 * Controls UI states, active tab inspection, settings persistence, and dispatching.
 */

const DEFAULT_WEBHOOK_URL = 'http://localhost:5678/webhook/ShadowDOM-Browser-Extension';

document.addEventListener('DOMContentLoaded', async () => {
  // Elements
  const tabTitleEl = document.getElementById('tabTitle');
  const tabUrlEl = document.getElementById('tabUrl');
  const quickElementsCountEl = document.getElementById('quickElementsCount');
  const quickShadowCountEl = document.getElementById('quickShadowCount');
  
  const sendBtn = document.getElementById('sendBtn');
  const statusBox = document.getElementById('statusBox');
  const statusIcon = document.getElementById('statusIcon');
  const statusTitle = document.getElementById('statusTitle');
  const statusMsg = document.getElementById('statusMsg');
  const statusMetrics = document.getElementById('statusMetrics');
  
  const metricStatusEl = document.getElementById('metricStatus');
  const metricShadowRootsEl = document.getElementById('metricShadowRoots');
  const metricSizeEl = document.getElementById('metricSize');
  const metricDurationEl = document.getElementById('metricDuration');

  const webhookUrlInput = document.getElementById('webhookUrlInput');
  const testWebhookBtn = document.getElementById('testWebhookBtn');
  const includeShadowDomCheckbox = document.getElementById('includeShadowDomCheckbox');
  const showNotificationsCheckbox = document.getElementById('showNotificationsCheckbox');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const resetSettingsBtn = document.getElementById('resetSettingsBtn');

  let activeTab = null;

  // Format bytes to KB / MB
  function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  // Load and apply settings
  async function loadSettings() {
    const data = await chrome.storage.local.get([
      'webhookUrl',
      'includeShadowDom',
      'showNotifications'
    ]);

    webhookUrlInput.value = data.webhookUrl || DEFAULT_WEBHOOK_URL;
    includeShadowDomCheckbox.checked = data.includeShadowDom !== undefined ? data.includeShadowDom : true;
    showNotificationsCheckbox.checked = data.showNotifications !== undefined ? data.showNotifications : true;
  }

  // Save settings
  async function saveSettings(notify = true) {
    const url = webhookUrlInput.value.trim() || DEFAULT_WEBHOOK_URL;
    await chrome.storage.local.set({
      webhookUrl: url,
      includeShadowDom: includeShadowDomCheckbox.checked,
      showNotifications: showNotificationsCheckbox.checked
    });
    if (notify) {
      showStatus('success', 'Configurações Salvas', 'Preferências salvas com sucesso no armazenamento local.');
    }
  }

  // Show status box
  function showStatus(type, title, msg, metrics = null) {
    statusBox.classList.remove('hidden', 'loading', 'success', 'error');
    statusBox.classList.add(type);

    if (type === 'loading') {
      statusIcon.textContent = '⏳';
    } else if (type === 'success') {
      statusIcon.textContent = '✅';
    } else if (type === 'error') {
      statusIcon.textContent = '❌';
    } else {
      statusIcon.textContent = 'ℹ️';
    }

    statusTitle.textContent = title;
    statusMsg.textContent = msg;

    if (metrics) {
      statusMetrics.classList.remove('hidden');
      metricStatusEl.textContent = metrics.status || 'OK';
      metricShadowRootsEl.textContent = metrics.shadowRoots || '0';
      metricSizeEl.textContent = metrics.size || '-';
      metricDurationEl.textContent = metrics.duration || '-';
    } else {
      statusMetrics.classList.add('hidden');
    }
  }

  // Inspect active tab
  async function inspectActiveTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
        tabTitleEl.textContent = 'Nenhuma aba ativa encontrada';
        sendBtn.disabled = true;
        return;
      }

      activeTab = tab;
      tabTitleEl.textContent = tab.title || 'Sem título';
      tabTitleEl.title = tab.title || '';
      tabUrlEl.textContent = tab.url || '';
      tabUrlEl.title = tab.url || '';

      // Check for restricted URLs (brave://, chrome://, edge://, about:)
      const isRestricted = !tab.url || 
        tab.url.startsWith('chrome://') || 
        tab.url.startsWith('brave://') || 
        tab.url.startsWith('edge://') || 
        tab.url.startsWith('chrome-extension://') || 
        tab.url.startsWith('view-source:') ||
        tab.url.startsWith('about:');

      if (isRestricted) {
        sendBtn.disabled = true;
        quickElementsCountEl.textContent = 'N/D';
        quickShadowCountEl.textContent = 'N/D';
        showStatus('error', 'Página Restrita', 'O navegador não permite extensões em páginas de sistema (brave://, chrome://). Navegue para um site web normal (http:// ou https://) para capturar o DOM.');
        return;
      }

      // Quick count of elements and shadow roots
      try {
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            let elements = 0;
            let shadowRoots = 0;
            function countNode(el) {
              elements++;
              if (el.shadowRoot) {
                shadowRoots++;
                for (const sc of el.shadowRoot.children) {
                  countNode(sc);
                }
              }
              for (const c of el.children) {
                countNode(c);
              }
            }
            if (document.documentElement) {
              countNode(document.documentElement);
            }
            return { elements, shadowRoots };
          }
        });

        if (res && res.result) {
          quickElementsCountEl.textContent = res.result.elements.toLocaleString('pt-BR');
          quickShadowCountEl.textContent = res.result.shadowRoots.toLocaleString('pt-BR');
        }
      } catch (scriptErr) {
        quickElementsCountEl.textContent = 'OK';
        quickShadowCountEl.textContent = 'OK';
      }

    } catch (err) {
      console.error('Erro ao inspecionar aba ativa:', err);
      tabTitleEl.textContent = 'Erro ao ler aba ativa';
      sendBtn.disabled = true;
    }
  }

  // Handle Send Button click
  sendBtn.addEventListener('click', async () => {
    if (!activeTab || !activeTab.id) return;

    // Save any pending input changes first
    await saveSettings(false);

    sendBtn.disabled = true;
    showStatus('loading', 'Coletando e Enviando...', 'Serializando toda a árvore DOM e Shadow Roots da página para o webhook do n8n...');

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'CAPTURE_AND_SEND',
        tabId: activeTab.id
      });

      if (response && response.success) {
        const payload = response.payload;
        const webhookResult = response.webhookResult;
        
        showStatus(
          'success',
          'Enviado com Sucesso!',
          `O DOM completo com Shadow DOM foi entregue ao n8n via webhook (${webhookUrlInput.value}).`,
          {
            status: `HTTP ${webhookResult.status}`,
            shadowRoots: `${payload.stats.shadowRootsCount}`,
            size: formatBytes(payload.stats.htmlLength),
            duration: `${payload.stats.durationMs}ms`
          }
        );

        // Update quick counts with accurate final count
        quickElementsCountEl.textContent = payload.stats.totalElements.toLocaleString('pt-BR');
        quickShadowCountEl.textContent = payload.stats.shadowRootsCount.toLocaleString('pt-BR');

      } else {
        const errDetail = response?.webhookResult?.error || response?.error || 'Verifique se o n8n está em execução em localhost:5678 e se o webhook está ativo.';
        showStatus(
          'error',
          'Falha no Envio',
          `Não foi possível enviar para o n8n: ${errDetail}`
        );
      }
    } catch (err) {
      showStatus(
        'error',
        'Erro na Extensão',
        `Ocorreu uma falha inesperada: ${err.message}`
      );
    } finally {
      sendBtn.disabled = false;
    }
  });

  // Handle Test Connection button
  testWebhookBtn.addEventListener('click', async () => {
    const url = webhookUrlInput.value.trim() || DEFAULT_WEBHOOK_URL;
    testWebhookBtn.disabled = true;
    testWebhookBtn.textContent = 'Testando...';

    showStatus('loading', 'Testando Webhook', `Enviando requisição de teste para ${url}...`);

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'TEST_WEBHOOK',
        url: url
      });

      if (response && response.success) {
        showStatus(
          'success',
          'Webhook Respondendo!',
          `Conexão bem-sucedida com o n8n (HTTP ${response.status}: ${response.statusText || 'OK'}).`,
          {
            status: `HTTP ${response.status}`,
            shadowRoots: '-',
            size: 'Ping',
            duration: 'OK'
          }
        );
      } else {
        const errMsg = response?.error || `HTTP ${response?.status}: ${response?.statusText || 'Erro'}`;
        showStatus(
          'error',
          'Webhook Inacessível',
          `Não foi possível comunicar com o webhook n8n em ${url}. Erro: ${errMsg}. Certifique-se de que o workflow do n8n está ativo ou com "Listen for test event" aguardando.`
        );
      }
    } catch (err) {
      showStatus('error', 'Falha no Teste', `Erro ao enviar teste: ${err.message}`);
    } finally {
      testWebhookBtn.disabled = false;
      testWebhookBtn.textContent = 'Testar';
    }
  });

  // Save settings button
  saveSettingsBtn.addEventListener('click', () => saveSettings(true));

  // Reset settings button
  resetSettingsBtn.addEventListener('click', async () => {
    webhookUrlInput.value = DEFAULT_WEBHOOK_URL;
    includeShadowDomCheckbox.checked = true;
    showNotificationsCheckbox.checked = true;
    await saveSettings(true);
  });

  // Auto-save on toggle change
  includeShadowDomCheckbox.addEventListener('change', () => saveSettings(false));
  showNotificationsCheckbox.addEventListener('change', () => saveSettings(false));

  // Init
  await loadSettings();
  await inspectActiveTab();
});
