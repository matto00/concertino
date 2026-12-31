'use strict';

const { red, hasHelpFlag } = require('./shared');
const { printUsage } = require('./help');

function cmdCompletion(args) {
  if (hasHelpFlag(args)) { printUsage('completion'); return; }
  const shell = args._[1] || 'fish';
  const CMDS = ['init', 'sync', 'update', 'validate', 'diff', 'doctor', 'watch', 'prune', 'upgrade', 'gates', 'completion', 'eject', 'migrate', 'answer', 'ask', 'rule', 'verify', 'report', 'queue', 'ticket', 'next', 'done', 'help'];
  const DESC = { init:'Interactive setup', sync:'Render harness files', update:'Update config fields and re-sync', validate:'Check config for errors', diff:'Show sync diff vs disk', doctor:'Check environment health', watch:'Live fleet dashboard', prune:'Remove old event logs', upgrade:'Detect stale generated files', gates:'List or run a gate', completion:'Print shell completion script', eject:'Print a rendered agent file', migrate:'Back-fill missing config fields', answer:'Answer a pending escalation', ask:'Register a form question', rule:'Record a driver ruling', verify:'Check that the owner answered', report:'Run a read-only report', queue:'Show or edit the ticket queue', ticket:'Check that a ticket is ready', next:'Name the next action of a run', done:'Check that an action happened', help:'Show help' };

  if (shell === 'fish') {
    const lines = [
      '# concertino fish completion — save to ~/.config/fish/completions/concertino.fish',
      '# Or add to config.fish: concertino completion fish | source',
      'set -l cmds ' + CMDS.join(' '),
      'complete -c concertino -f',
      ...CMDS.map((c) => `complete -c concertino -n "not __fish_seen_subcommand_from $cmds" -a ${c} -d "${DESC[c]}"`),
      'complete -c concertino -l out    -r -d "Project root directory"',
      'complete -c concertino -l config -r -d "Path to concertino.config.json"',
      'complete -c concertino -n "__fish_seen_subcommand_from sync update" -l dry-run -d "Preview without writing"',
      'complete -c concertino -n "__fish_seen_subcommand_from sync diff"   -l harness -r -d "claude-code,codex,opencode"',
      'complete -c concertino -n "__fish_seen_subcommand_from init" -l example -r -d "helio, generic, or opencode-ollama"',
      'complete -c concertino -n "__fish_seen_subcommand_from init" -l yes -d "Non-interactive defaults"',
      'complete -c concertino -n "__fish_seen_subcommand_from gates" -l run -r -d "Gate name"',
      'complete -c concertino -n "__fish_seen_subcommand_from completion" -a "fish zsh bash" -d "Shell"',
      'complete -c concertino -n "__fish_seen_subcommand_from prune" -l dry-run -d "Preview without writing"',
      'complete -c concertino -n "__fish_seen_subcommand_from eject" -l role -r -a "orchestrator executor evaluator skeptic auditor" -d "Agent role"',
      'complete -c concertino -n "__fish_seen_subcommand_from eject" -l harness -r -a "claude-code codex opencode" -d "Target harness"',
      'complete -c concertino -n "__fish_seen_subcommand_from migrate" -l dry-run -d "Preview without writing"',
      'complete -c concertino -n "__fish_seen_subcommand_from answer" -l sub -r -d "Sub-answer index (1-based)"',
      'complete -c concertino -n "__fish_seen_subcommand_from answer" -l total -r -d "Sub-answer total"',
      'complete -c concertino -n "__fish_seen_subcommand_from answer" -l escalation-id -r -d "Escalation id to answer"',
      'complete -c concertino -n "__fish_seen_subcommand_from ask" -l question -r -d "Question wording"',
      'complete -c concertino -n "__fish_seen_subcommand_from ask" -l option -r -d "label=option"',
      'complete -c concertino -n "__fish_seen_subcommand_from ask" -l means -r -d "What the option means"',
      'complete -c concertino -n "__fish_seen_subcommand_from rule" -l reason -r -d "Why"',
      'complete -c concertino -n "__fish_seen_subcommand_from report" -a "followup-survival parked tokens rounds" -d "Report"',
      'complete -c concertino -n "__fish_seen_subcommand_from report" -l runs -r -d "Runs folder (rounds)"',
      'complete -c concertino -n "__fish_seen_subcommand_from report" -l since -r -d "First delivery date (rounds)"',
      'complete -c concertino -n "__fish_seen_subcommand_from report" -l first -r -d "First N tickets (rounds)"',
      'complete -c concertino -n "__fish_seen_subcommand_from report" -l defects -r -d "Defect list (rounds)"',
      'complete -c concertino -n "__fish_seen_subcommand_from queue" -a "add set move drop next plan" -d "Queue command"',
      'complete -c concertino -n "__fish_seen_subcommand_from ticket" -a check -d "Ticket command"',
    ];
    process.stdout.write(lines.join('\n') + '\n');

  } else if (shell === 'zsh') {
    const args_map = {
      'sync|update': '"--dry-run[preview without writing]" "--out=[project root]:dir:_files -/" "--config=[config path]:file:_files" "--harness=[harnesses]:harness:(claude-code codex opencode)"',
      'diff':        '"--out=[project root]:dir:_files -/" "--config=[config path]:file:_files" "--harness=[harnesses]:harness:(claude-code codex opencode)"',
      'validate|doctor|upgrade': '"--out=[project root]:dir:_files -/" "--config=[config path]:file:_files"',
      'init':        '"--out=[project root]:dir:_files -/" "--example=[profile]:ex:(helio generic opencode-ollama)" "--yes[use defaults]"',
      'gates':       '"--run=[gate name]:gate:" "--out=[project root]:dir:_files -/" "--config=[config path]:file:_files"',
      'completion':  '":shell:(fish zsh bash)"',
      'watch':       '"--out=[project root]:dir:_files -/" "--config=[config path]:file:_files"',
      'prune':       '"--dry-run[preview without writing]"',
      'eject':       '"--role=[agent role]:role:(orchestrator executor evaluator skeptic auditor)" "--harness=[target harness]:harness:(claude-code codex opencode)"',
      'migrate':     '"--dry-run[preview without writing]"',
      'answer':      '"--sub=[sub-answer index]:index:" "--total=[sub-answer total]:total:" "--escalation-id=[escalation id]:id:"',
      'ask':         '"--question[question wording]:text:" "--option[label=option]:map:" "--means[what the option means]:text:" "--out=[project root]:dir:_files -/"',
      'rule':        '"--reason[why]:text:" "--out=[project root]:dir:_files -/"',
      'verify':      '"--out=[project root]:dir:_files -/"',
      'report':      '":report:(followup-survival parked tokens rounds)" "--out=[project root]:dir:_files -/" "--config=[config path]:file:_files" "--runs=[runs folder]:dir:_files -/" "--since=[first delivery date]:date:" "--first=[first N tickets]:n:" "--defects=[defect list]:file:_files"',
      'queue':       '":command:(add set move drop next plan)" "--json[print JSON]" "--out=[project root]:dir:_files -/" "--config=[config path]:file:_files"',
      'ticket':      '":command:(check)" "--json[print JSON]" "--out=[project root]:dir:_files -/" "--config=[config path]:file:_files"',
      'next|done':   '"--json[print JSON]" "--out=[project root]:dir:_files -/"',
    };
    const lines = [
      '#compdef concertino',
      '# concertino zsh completion — save to a $fpath dir, e.g. ~/.zsh/completions/_concertino',
      '_concertino() {',
      '  local -a cmds',
      '  cmds=(' + CMDS.map((c) => c + ':"' + DESC[c] + '"').join(' ') + ')',
      '  if (( CURRENT == 2 )); then _describe "commands" cmds',
      '  else case $words[2] in',
      ...Object.entries(args_map).map(([pat, flags]) => `    ${pat}) _arguments ${flags} ;;`),
      '  esac; fi',
      '}',
      '_concertino "$@"',
    ];
    process.stdout.write(lines.join('\n') + '\n');

  } else if (shell === 'bash') {
    const lines = [
      '# concertino bash completion — add to ~/.bashrc: source <(concertino completion bash)',
      '_concertino_complete() {',
      '  local cur="${COMP_WORDS[COMP_CWORD]}" prev="${COMP_WORDS[COMP_CWORD-1]}"',
      '  if [[ $COMP_CWORD -eq 1 ]]; then',
      '    COMPREPLY=($(compgen -W "' + CMDS.join(' ') + '" -- "$cur"))',
      '  else case "$prev" in',
      '    --out|--config) COMPREPLY=($(compgen -d -- "$cur")) ;;',
      '    --harness)  COMPREPLY=($(compgen -W "claude-code codex opencode" -- "$cur")) ;;',
      '    --example)  COMPREPLY=($(compgen -W "helio generic opencode-ollama" -- "$cur")) ;;',
      '    --run)      COMPREPLY=() ;;',
      '    --role)     COMPREPLY=($(compgen -W "orchestrator executor evaluator skeptic auditor" -- "$cur")) ;;',
      '    --sub|--total|--escalation-id) COMPREPLY=() ;;',
      '    completion) COMPREPLY=($(compgen -W "fish zsh bash" -- "$cur")) ;;',
      '    report)     COMPREPLY=($(compgen -W "followup-survival parked tokens rounds --runs= --since= --first= --defects=" -- "$cur")) ;;',
      '    queue)      COMPREPLY=($(compgen -W "add set move drop next plan" -- "$cur")) ;;',
      '    ticket)     COMPREPLY=($(compgen -W "check" -- "$cur")) ;;',
      '    *)          COMPREPLY=($(compgen -W "--out --config --dry-run --harness --run --yes --example --role --sub --total --escalation-id" -- "$cur")) ;;',
      '  esac; fi',
      '}',
      'complete -F _concertino_complete concertino',
    ];
    process.stdout.write(lines.join('\n') + '\n');

  } else {
    console.error(red('error: ') + 'unknown shell "' + shell + '" — supported: fish zsh bash');
    process.exit(1);
  }
}

module.exports = { cmdCompletion };
