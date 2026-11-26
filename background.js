/**
 * Background Service Worker for ShadowDOM-Browser-Extension
 * Manages webhook dispatching, context menus, notifications, and badges.
 */

const DEFAULT_WEBHOOK_URL = 'http://localhost:5678/webhook/ShadowDOM-Browser-Extension';

// Initialize default settings on install
chrome.runtime.onInstalled.addListener(async (details) => {
  const current = await chrome.storage.local.get(['webhookUrl', 'includeShadowDom', 'showNotifications']);
  
  await chrome.storage.local.set({
    webhookUrl: current.webhookUrl || DEFAULT_WEBHOOK_URL,
    includeShadowDom: current.includeShadowDom !== undefined ? current.includeShadowDom : true,
    showNotifications: current.showNotifications !== undefined ? current.showNotifications : true
  });

  // Create context menu entry
  chrome.contextMenus.create({
    id: 'send-dom-to-n8n',
    title: '🚀 Enviar DOM para n8n (Webhook)',
    contexts: ['page', 'action']
  });

  console.log('[ShadowDOM-Extension] Service Worker instalado com sucesso.', details.reason);
});

// Helper to set badge status
async function setBadge(text, color, durationMs = 3000) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    if (durationMs > 0) {
      setTimeout(async () => {
        const currentText = await chrome.action.getBadgeText({});
        if (currentText === text) {
          await chrome.action.setBadgeText({ text: '' });
        }
      }, durationMs);
    }
  } catch (err) {
    console.warn('Erro ao atualizar badge:', err);
  }
}

// Function executed inside page context to capture DOM
function injectSerializerAndCapture(options) {
  if (window.__shadowDomSerializer && window.__shadowDomSerializer.capturePageDOM) {
    return window.__shadowDomSerializer.capturePageDOM(options);
  }

  // Fallback standalone serializer if content script isn't loaded
  const voidElements = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);
  const rawTextElements = new Set(['script', 'style', 'textarea', 'title']);

  function escapeHtml(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function escapeAttr(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  const stats = { elementsCount: 0, shadowRootsCount: 0, startTime: performance.now() };

  function serialize(node) {
    if (!node) return '';
    if (node.nodeType === Node.DOCUMENT_TYPE_NODE) return `<!DOCTYPE ${node.name || 'html'}>\n`;
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      return (parent && rawTextElements.has(parent.tagName.toLowerCase())) ? (node.textContent || '') : escapeHtml(node.textContent || '');
    }
    if (node.nodeType === Node.COMMENT_NODE) return `<!--${node.textContent || ''}-->`;
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE || node.nodeType === Node.DOCUMENT_NODE) {
      let f = '';
      for (const c of node.childNodes) f += serialize(c);
      return f;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      stats.elementsCount++;
      const tag = node.tagName.toLowerCase();
      let attrs = '';
      if (node.attributes) {
        for (let i = 0; i < node.attributes.length; i++) {
          const a = node.attributes[i];
          attrs += ` ${a.name}="${escapeAttr(a.value)}"`;
        }
      }
      if (voidElements.has(tag)) return `<${tag}${attrs}>`;

      let inner = '';
      if (options.includeShadowDom !== false && node.shadowRoot) {
        stats.shadowRootsCount++;
        const mode = node.shadowRoot.mode || 'open';
        inner += `<template shadowrootmode="${mode}">`;
        for (const sc of node.shadowRoot.childNodes) inner += serialize(sc);
        inner += `</template>`;
      }
      if (rawTextElements.has(tag)) {
        inner += node.textContent || '';
      } else {
        for (const c of node.childNodes) inner += serialize(c);
      }
      return `<${tag}${attrs}>${inner}</${tag}>`;
    }
    return '';
  }

  const doctype = document.doctype ? serialize(document.doctype) : '<!DOCTYPE html>\n';
  const fullHtml = doctype + serialize(document.documentElement);
  return {
    url: window.location.href,
    title: document.title || window.location.hostname,
    timestamp: new Date().toISOString(),
    stats: {
      totalElements: stats.elementsCount,
      shadowRootsCount: stats.shadowRootsCount,
      htmlLength: fullHtml.length,
      durationMs: Math.round(performance.now() - stats.startTime)
    },
    dom: fullHtml
  };
}

// Send payload via POST to n8n webhook
async function postToWebhook(url, payload) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ShadowDOM-Browser-Extension/1.0'
      },
      body: JSON.stringify(payload)
    });

    const isOk = response.ok;
    let responseBody = null;
    try {
      responseBody = await response.json();
    } catch {
      try {
        responseBody = await response.text();
      } catch {
        responseBody = null;
      }
    }

    return {
      success: isOk,
      status: response.status,
      statusText: response.statusText,
      responseBody
    };
  } catch (err) {
    return {
      success: false,
      status: 0,
      error: err.message || 'Falha ao conectar com o webhook. Verifique se o n8n está ativo.'
    };
  }
}

// Orchestrates tab capture and sending
async function handleCaptureAndSend(tabId) {
  const { webhookUrl = DEFAULT_WEBHOOK_URL, includeShadowDom = true, showNotifications = true } = await chrome.storage.local.get([
    'webhookUrl',
    'includeShadowDom',
    'showNotifications'
  ]);

  await setBadge('...', '#3b82f6', 0);

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: injectSerializerAndCapture,
      args: [{ includeShadowDom }]
    });

    if (!result || !result.result) {
      throw new Error('Não foi possível extrair o DOM da página ativa.');
    }

    const payload = result.result;
    const webhookResult = await postToWebhook(webhookUrl, payload);

    if (webhookResult.success) {
      await setBadge('✓', '#10b981', 4000);
      if (showNotifications) {
        chrome.notifications?.create({
          type: 'basic',
          iconUrl: 'icons/icon-128.png',
          title: 'DOM Enviado ao n8n!',
          message: `${payload.stats.totalElements} elementos e ${payload.stats.shadowRootsCount} Shadow Roots enviados com sucesso (HTTP ${webhookResult.status}).`
        });
      }
      return { success: true, payload, webhookResult };
    } else {
      await setBadge('ERR', '#ef4444', 5000);
      if (showNotifications) {
        chrome.notifications?.create({
          type: 'basic',
          iconUrl: 'icons/icon-128.png',
          title: 'Falha no Envio ao n8n',
          message: webhookResult.error || `Erro HTTP ${webhookResult.status}: ${webhookResult.statusText}`
        });
      }
      return { success: false, payload, webhookResult };
    }
  } catch (err) {
    await setBadge('ERR', '#ef4444', 5000);
    return { success: false, error: err.message };
  }
}

// Context menu click listener
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'send-dom-to-n8n' && tab?.id) {
    await handleCaptureAndSend(tab.id);
  }
});

// Commands (keyboard shortcut) listener
chrome.commands?.onCommand?.addListener(async (command) => {
  if (command === 'send-dom-shortcut') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await handleCaptureAndSend(tab.id);
    }
  }
});

// Runtime message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case 'CAPTURE_AND_SEND': {
        const tabId = message.tabId;
        const res = await handleCaptureAndSend(tabId);
        sendResponse(res);
        break;
      }

      case 'SEND_TO_WEBHOOK': {
        const { url, payload } = message;
        const res = await postToWebhook(url, payload);
        if (res.success) {
          await setBadge('✓', '#10b981', 3000);
        } else {
          await setBadge('ERR', '#ef4444', 4000);
        }
        sendResponse(res);
        break;
      }

      case 'TEST_WEBHOOK': {
        const { url } = message;
        const pingPayload = {
          event: 'test_connection',
          source: 'ShadowDOM-Browser-Extension',
          message: 'Teste de conectividade do webhook com n8n',
          timestamp: new Date().toISOString()
        };
        const res = await postToWebhook(url, pingPayload);
        sendResponse(res);
        break;
      }

      default:
        sendResponse({ error: 'Comando desconhecido' });
    }
  })();
  return true; // Keep message channel open for async response
});
