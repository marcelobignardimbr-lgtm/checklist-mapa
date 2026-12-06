/* Ajuda do app. ATUALIZAR a cada mudança de funcionamento. */
(function () {
  'use strict';
  const { h } = U;

  const TOPICOS = [
    ['Fazer uma avaliação', [
      'Em Início, confira a data e toque em Começar.',
      'Responda por seção (A a G). Tudo é salvo sozinho.',
      'No fim de cada seção: "Pular para outra seção" vai direto a qualquer uma, e "Ver prévia do relatório" mostra como está ficando, sem fechar a avaliação.',
      'Não avaliado é o estado inicial e não impede fechar. Não aplicável pede uma justificativa, que pode ser pulada.',
      'Itens 1 a 42: Conforme ou Não conforme. Itens 43 a 47: SIM ou NÃO. É irregularidade o SIM nos itens 43 a 46 e o NÃO no item 47.',
      'Em alguns itens (6, 9, 10 e 22) aparece uma pergunta a mais quando há falha. Ela muda o grau estimado.',
      'RR é o item de Risco Regulatório. Obrigatório é o item que, com falha, leva a ação fiscal.',
    ]],
    ['Locais, observações e fotos', [
      'Na falha, marque o local da fábrica (pode ser mais de um). Em alguns itens, toque em "Informar local".',
      'A observação é o texto que vai para o relatório. Sem ela, o app usa uma frase pronta do item.',
      'Câmera e Galeria anexam fotos. Toque no lápis para marcar a foto com círculo, retângulo ou seta.',
      'No alto, em Locais, você inclui, renomeia, ordena ou desativa os locais.',
    ]],
    ['Nota sugerida', [
      'É uma simulação interna, nunca a classificação oficial do MAPA.',
      'Grau regulatório estimado: 0, 1 ou 2, o maior entre as falhas.',
      'Índice interno de 0 a 100. Com falha em item RR ou de grau 2, a faixa é no máximo "Atenção". SIM nos itens 43 a 46 deixa "Crítico".',
      'A conclusão é sugerida pelo app e você pode trocar.',
    ]],
    ['Plano de ação', [
      'Cada falha cria uma linha, com prazo sugerido de 30 dias.',
      'Alerta 7 dias antes do prazo (14 nos itens RR). Passou o prazo, fica Atrasada.',
      'Resultado "Não eficaz" reabre a ação.',
      'Se o item deixa de ter falha, a linha não é apagada.',
      'Na tela Plano de ação, baixe em Excel (.xlsx) ou .csv. Sai o que estiver no filtro.',
    ]],
    ['Assinaturas, relatório e PDF', [
      'Assine no fim do Resumo, antes de fechar o checklist.',
      'No Resumo, toque em Relatório e PDF.',
      'Escolha: relatório descritivo, plano de ação no modelo do MAPA ou termo com os 47 itens.',
      'No descritivo, cada problema aparece com as suas fotos logo abaixo. Também dá para escolher parágrafo corrido ou tópicos.',
      'No descritivo, você pode reescrever os textos. "Copiar para o Claude" prepara o texto para melhorar a redação.',
      'Toque em Preparar PDF e depois em Salvar PDF. O app não envia nada ao MAPA.',
    ]],
    ['Entrar, celular e computador', [
      'Entre com seu usuário e senha. Sem internet, entra quem já entrou antes naquele aparelho.',
      'Tudo é salvo primeiro no aparelho e sobe sozinho quando há internet, com o app aberto. No alto aparece "Sincronizado" ou quanto falta enviar.',
      'Antes de continuar em outro aparelho, espere aparecer "Sincronizado".',
      'Se o mesmo campo for mudado em dois aparelhos sem internet, vale o do último que sincronizar. Mudanças em campos diferentes são juntadas.',
      'Fotos vão para a pasta "Checklist MAPA - fotos" no seu Google Drive. No outro aparelho, são baixadas quando aparecem (precisa de internet).',
      'Em Conta você troca a senha, sai e, se for administrador, cadastra usuários.',
      'Enquanto o servidor não estiver ligado, não há senha e tudo fica só no aparelho.',
    ]],
    ['Seus dados', [
      'Limpar os dados do navegador apaga o que ainda não foi enviado.',
      'Salve o PDF e a planilha do que for importante.',
    ]],
  ];

  App.registrar('ajuda', () => h('div', { class: 'pagina estreita' }, h('h1', null, 'Ajuda'),
    ...TOPICOS.map(([titulo, linhas]) => h('div', { class: 'cartao' }, h('h3', null, titulo), h('ul', null, ...linhas.map((t) => h('li', null, t)))))));
})();
