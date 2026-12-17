import { initEditorLibrary } from '../editor-library.js';

export function initA4Sidebar(root = document, isPriceTag = false) {
  return initEditorLibrary({ root, prefix: 'a4', panels: [
    { id: 'background', name: isPriceTag ? 'seleção de temas' : 'seleção de fundos', title: isPriceTag ? 'Temas do Precificador' : 'Seleção de fundos', section: '#a4-background-settings', focus: '.a4-background[aria-pressed="true"], #a4-no-background' },
    { id: 'products', name: 'seleção de produtos', title: 'Seleção de produtos', section: '#a4-catalog-settings', focus: '#a4-search' },
    { id: 'page', name: 'configuração da página', title: 'Configuração da página', section: '#a4-page-settings', focus: '#a4-orientation, .a4-layout[aria-pressed="true"]' },
  ] });
}
