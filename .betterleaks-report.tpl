{{- $output := list -}}
{{- range . -}}
{{- $output = append $output (dict "RuleID" .RuleID "Description" .Description "File" .File "StartLine" .StartLine "EndLine" .EndLine "StartColumn" .StartColumn "EndColumn" .EndColumn "Commit" .Commit) -}}
{{- end -}}
{{ $output | toJson }}
