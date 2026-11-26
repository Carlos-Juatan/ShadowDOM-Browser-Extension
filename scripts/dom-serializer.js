/**
 * DOM & Shadow DOM Serializer for ShadowDOM-Browser-Extension
 * Traverses standard DOM trees and encapsulates open Shadow DOM roots
 * into standard Declarative Shadow DOM (<template shadowrootmode="...">) syntax.
 */

(function () {
  const voidElements = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);

  const rawTextElements = new Set([
    'script', 'style', 'textarea', 'title'
  ]);

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * Serializes a single DOM node recursively, including any open shadow roots.
   */
  function serializeNode(node, options, stats) {
    if (!node) return '';

    // DocumentType
    if (node.nodeType === Node.DOCUMENT_TYPE_NODE) {
      return `<!DOCTYPE ${node.name || 'html'}>\n`;
    }

    // Text Node
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      const parentTag = parent ? parent.tagName.toLowerCase() : '';
      if (rawTextElements.has(parentTag)) {
        return node.textContent || '';
      }
      return escapeHtml(node.textContent || '');
    }

    // Comment Node
    if (node.nodeType === Node.COMMENT_NODE) {
      return `<!--${node.textContent || ''}-->`;
    }

    // Document Fragment / Document
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE || node.nodeType === Node.DOCUMENT_NODE) {
      let fragmentHtml = '';
      for (const child of node.childNodes) {
        fragmentHtml += serializeNode(child, options, stats);
      }
      return fragmentHtml;
    }

    // Element Node
    if (node.nodeType === Node.ELEMENT_NODE) {
      stats.elementsCount++;
      const tag = node.tagName.toLowerCase();

      // Serializar atributos
      let attrs = '';
      if (node.attributes) {
        for (let i = 0; i < node.attributes.length; i++) {
          const attr = node.attributes[i];
          attrs += ` ${attr.name}="${escapeAttr(attr.value)}"`;
        }
      }

      // Elementos void não possuem fechamento
      if (voidElements.has(tag)) {
        return `<${tag}${attrs}>`;
      }

      let inner = '';

      // Capturar Shadow DOM caso presente
      if (options.includeShadowDom !== false && node.shadowRoot) {
        stats.shadowRootsCount++;
        const mode = node.shadowRoot.mode || 'open';
        inner += `<template shadowrootmode="${mode}">`;
        for (const shadowChild of node.shadowRoot.childNodes) {
          inner += serializeNode(shadowChild, options, stats);
        }
        inner += `</template>`;
      }

      // Conteúdo filho
      if (rawTextElements.has(tag)) {
        inner += node.textContent || '';
      } else {
        for (const child of node.childNodes) {
          inner += serializeNode(child, options, stats);
        }
      }

      return `<${tag}${attrs}>${inner}</${tag}>`;
    }

    return '';
  }

  /**
   * Main function to capture and return the page DOM with Shadow DOM
   */
  function capturePageDOM(options = {}) {
    const stats = {
      elementsCount: 0,
      shadowRootsCount: 0,
      startTime: performance.now()
    };

    let doctype = '<!DOCTYPE html>\n';
    if (document.doctype) {
      doctype = serializeNode(document.doctype, options, stats);
    }

    const htmlString = doctype + serializeNode(document.documentElement, options, stats);
    const durationMs = Math.round(performance.now() - stats.startTime);

    return {
      url: window.location.href,
      title: document.title || window.location.hostname,
      timestamp: new Date().toISOString(),
      stats: {
        totalElements: stats.elementsCount,
        shadowRootsCount: stats.shadowRootsCount,
        htmlLength: htmlString.length,
        durationMs: durationMs
      },
      dom: htmlString
    };
  }

  // Export to global scope for injection
  window.__shadowDomSerializer = {
    capturePageDOM,
    countShadowRoots: function () {
      let elements = 0;
      let shadowRoots = 0;
      function scan(root) {
        elements++;
        if (root.shadowRoot) {
          shadowRoots++;
          for (const child of root.shadowRoot.children) {
            scan(child);
          }
        }
        for (const child of root.children) {
          scan(child);
        }
      }
      if (document.documentElement) {
        scan(document.documentElement);
      }
      return { elements, shadowRoots };
    }
  };

  return capturePageDOM;
})();
