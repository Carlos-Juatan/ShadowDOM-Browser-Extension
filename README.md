# ShadowDOM-Browser-Extension 🚀

Extensão para navegadores baseados em Chromium (**Brave**, Chrome, Edge) desenvolvida para capturar **todo o DOM de qualquer página web (incluindo Web Components e árvores Shadow DOM)** e enviar os dados automaticamente para um webhook do **n8n** rodando em `localhost:5678`.

---

## 📋 Características Principais

- ⚡ **Botão de Envio Direto**: Popup moderno e intuitivo no navegador com feedback em tempo real (carregando, sucesso, falha e métricas).
- 👻 **Captura de Shadow DOM**: Diferente do `document.documentElement.outerHTML` padrão (que ignora nós `#shadow-root`), esta extensão percorre recursivamente todos os nós e encapsula os Shadow Roots no padrão moderno **Declarative Shadow DOM** (`<template shadowrootmode="open">`).
- 📡 **Integração n8n**: Envia payload estruturado via `POST` diretamente para `http://localhost:5678/webhook/ShadowDOM-Browser-Extension`.
- ⚙️ **Configuração Flexível**: Permite alterar o endereço do webhook ou porta do n8n diretamente pelo popup e salvar nas preferências.
- 🧪 **Botão de Teste**: Testa a conectividade com o n8n sem precisar capturar a página.
- ⌨️ **Atalho de Teclado**: Pressione `Alt+Shift+D` para disparar o envio rapidamente.
- 🖱️ **Menu de Contexto**: Clique com o botão direito na página e selecione *"🚀 Enviar DOM para n8n"*.
- 🔔 **Notificações e Badges**: Indicador visual no ícone da extensão (`✓` verde em caso de sucesso, `ERR` vermelho em caso de erro).

---

## 📦 Estrutura do Projeto

```
ShadowDOM-Browser-Extension/
├── manifest.json              # Configuração Manifest V3 da extensão
├── background.js              # Service Worker (envio seguro, badges, menu de contexto)
├── icons/                     # Ícones da extensão nos tamanhos exigidos
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
├── popup/                     # Interface do usuário (janela popup)
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── scripts/                   # Utilitários de serialização
│   └── dom-serializer.js
├── n8n-workflow-example.json  # Workflow de exemplo pronto para importar no n8n
└── README.md
```

---

## 🚀 Como Instalar no Brave Browser

1. Abra o Brave e acesse:
   ```
   brave://extensions
   ```
2. No canto superior direito, ative a opção **Modo do desenvolvedor** (*Developer mode*).
3. Clique no botão **Carregar sem compactação** (*Load unpacked*).
4. Selecione a pasta deste projeto:
   ```
   /home/carj-home/Documentos/_Dev_Ops_/Browser/ShadowDOM-Browser-Extension
   ```
5. A extensão **ShadowDOM-Browser-Extension** aparecerá na sua lista de extensões ativas!
6. Recomendado: Clique no ícone de "quebra-cabeça" na barra de ferramentas do Brave e fixe (*pin*) a extensão para fácil acesso.

---

## ⚙️ Configuração no n8n

### 1. Criando o Webhook no n8n
1. No seu n8n (`http://localhost:5678`), crie um novo Workflow.
2. Adicione um nó **Webhook**:
   - **HTTP Method**: `POST`
   - **Path**: `ShadowDOM-Browser-Extension`
   - **Response Mode**: `On Received` ou `When Last Node Finishes`
   - **Response Code**: `200`
3. A URL de produção ficará:
   ```
   http://localhost:5678/webhook/ShadowDOM-Browser-Extension
   ```
   *(Ou `http://localhost:5678/webhook-test/ShadowDOM-Browser-Extension` durante os testes no canvas do n8n)*.

> **Dica**: Você pode importar o arquivo [`n8n-workflow-example.json`](file:///home/carj-home/Documentos/_Dev_Ops_/Browser/ShadowDOM-Browser-Extension/n8n-workflow-example.json) diretamente no seu n8n via menu **Workflows > Import from File**.

---

## 📤 Formato do Payload Enviado ao n8n

O webhook recebe um corpo JSON estruturado no seguinte formato:

```json
{
  "url": "https://exemplo.com.br/artigo",
  "title": "Título da Página",
  "timestamp": "2026-11-26T21:40:00.000Z",
  "stats": {
    "totalElements": 1420,
    "shadowRootsCount": 12,
    "htmlLength": 85400,
    "durationMs": 18
  },
  "dom": "<!DOCTYPE html>\n<html><head>...</head><body><my-component><template shadowrootmode=\"open\"><div class=\"shadow-content\">...</div></template></my-component></body></html>"
}
```

No n8n, você pode acessar:
- `$json.body.dom` para obter o HTML completo.
- `$json.body.url` para a URL de origem.
- `$json.body.stats.shadowRootsCount` para a quantidade de Shadow Roots capturados.

---

## 🛠️ Tecnologias Utilizadas
- **Manifest V3** (padrão mais recente do Chromium)
- **Declarative Shadow DOM** (`shadowrootmode`)
- **Chrome / Brave Extensions APIs** (`chrome.scripting`, `chrome.storage`, `chrome.action`, `chrome.contextMenus`)
- **Vanilla JavaScript, HTML5 & CSS3** sem dependências externas pesadas.
