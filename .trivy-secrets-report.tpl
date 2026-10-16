{{- $results := list -}}
{{- range . -}}
{{- $secrets := list -}}
{{- range .Secrets -}}
{{- $secrets = append $secrets (dict "RuleID" .RuleID "Category" .Category "Severity" .Severity "Title" .Title "StartLine" .StartLine "EndLine" .EndLine) -}}
{{- end -}}
{{- $results = append $results (dict "Target" .Target "Secrets" $secrets) -}}
{{- end -}}
{{ dict "Results" $results | toJson }}
