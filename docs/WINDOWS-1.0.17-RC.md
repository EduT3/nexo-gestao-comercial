# NEXO Balcão 1.0.17 — homologação no Windows 11

## Mudanças

Painel Início com indicadores e prioridades; Estoque alinhado e mais legível; Contas e Caixa com resumos por período. Em Contas, o PIN de leitura aparece ao escolher **Consultar com PIN**, e não ao entrar na aba. O Guard continua protegendo as operações configuradas.

## Testes de 15/12/2026

Windows 11 Pro 26H2, x64, build 26300.10251. Somente dados fictícios. Pacote NSIS x64 sem assinatura digital, build `NEXO-4E9D6E661A5A923A`, SHA-256 `D490FEF9C5490ECB6EA8A8DFCDD1DE6D5FF30531647059559132987ADE2A770D`.

- **254 testes em 55 arquivos**, tipagem e build verificados no Node 24. Estoque, Caixa e Guard também exercitados no executável extraído do pacote exato.
- **Instalação limpa 1.0.17:** NSIS validado no caminho padrão por usuário, incluindo atalhos, registro e primeiro acesso. A desinstalação removeu o aplicativo e preservou byte a byte o banco e o Guard fictícios.
- **Atualização real 1.0.15 → 1.0.17:** o atualizador recebeu o pacote exato por um feed de teste local. Um download interrompido preservou a origem; a nova tentativa instalou a candidata e exibiu recibo de conclusão. Venda, estoque, caixa e Guard permaneceram íntegros.
- **Caminho com espaços e acento:** a atualização completa também passou, com download interrompido e nova tentativa em cache limpo. O primeiro ensaio reaproveitou o download do teste anterior e, por isso, não exercitou a interrupção.
- **Retorno real à 1.0.15:** após reinstalação via NSIS, a versão antiga abriu a cópia fictícia pré-atualização e confirmou os mesmos registros.
- **Achado de bancada:** o instalador seguiu uma localização temporária registrada por um teste anterior, mesmo depois de remover a entrada de desinstalação. A instalação limpa passou após retirar também a entrada de localização. A correção foi do estado local; o código do instalador não mudou.

## Recuperação e publicação

O [teste complementar no GitHub Actions](https://github.com/EduT3/nexo-gestao-comercial/actions/runs/49577877777) interrompeu o NSIS enquanto o manifesto da versão anterior era removido ou substituído. O banco e o Guard fictícios permaneceram idênticos byte a byte. A reinstalação no mesmo caminho, o registro e a abertura do app passaram sem limpeza manual. O teste rodou em Windows Server 2025; não foi provocado no Windows 11 de uso diário.

A [1.0.17 foi publicada como versão estável](https://github.com/EduT3/nexo-gestao-comercial/releases/tag/v1.0.17). O manifesto público `latest.yml` foi verificado e corresponde ao pacote homologado.

Veja a versão pública e os arquivos na [página de releases](https://github.com/EduT3/nexo-gestao-comercial/releases).
