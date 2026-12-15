# NEXO Balcão 1.0.17 — candidata, não publicada

## O que mudou

Novo painel Início, Estoque com leitura e ações alinhadas, e novos resumos de Contas e Caixa. Consultas de Contas protegidas pelo Guard são abertas explicitamente com **Consultar com PIN**. A autorização de operações protegidas continua obrigatória.

## Evidências de 15 de dezembro de 2026

- Windows 11 Pro 26H2, x64, build 26300.10251. Testes com base fictícia e contexto Chromium offline.
- Instalador NSIS x64, build `NEXO-4E9D6E661A5A923A`, 124.298.685 bytes. Instalador, blockmap e `latest.yml` conferidos; candidato sem assinatura digital. Não usar o manifesto no canal público antes da homologação.
- O aplicativo extraído do instalador passou no fluxo de vendas, estoque, contas, caixa, cancelamento e Guard. O teste 1.0.15 → 1.0.17 reutilizou base fictícia mantendo vendas, produto, caixa e Guard. Uma cópia pré-troca da base voltou a abrir com a 1.0.15. Isso valida compatibilidade da carga, **não** testa atualização pelo instalador.
- A instalação limpa, a atualização NSIS no caminho padrão, a recuperação da interrupção e a validação do desinstalador continuam pendentes em Windows 11 descartável. Não usar o perfil principal para essa rodada.

## Gate de publicação

1. Em uma VM Windows 11 de teste, registre build, conta padrão, snapshot e os hashes do instalador oficial 1.0.15 e da candidata 1.0.17.
2. Em perfil limpo, instale 1.0.17 no caminho proposto, abra, confira atalhos e registro de desinstalação, e confirme que desinstalar não apaga a base fictícia.
3. No snapshot de origem, instale 1.0.15, semeie venda/caixa/estoque e Guard fictícios e gere backup validado. Atualize pelo aplicativo usando feed isolado. Registre saída e log do NSIS, recibo, banco, Guard e versão em execução.
4. Repita com caminho com espaços e acentos; teste interrupção só em snapshot. Para voltar à anterior, restaure também a base pré-migração e confirme sua abertura. Resolver ou explicar qualquer erro de remoção de arquivos antes de promover.
5. Só publique a release e seu manifesto depois de conferir o instalador efetivamente testado e que o repositório aponta para o mesmo código.
