package services

import (
	"encoding/json"

	"warehouse-app/internal/trace"
)

// TraceEvent يسجّل حدثاً من الواجهة (فتح نافذة، اختيار نوع...). البيانات JSON اختيارية.
func (s *BackupService) TraceEvent(scope, action, data string) {
	var m map[string]any
	_ = json.Unmarshal([]byte(data), &m)
	trace.Event(scope, action, m)
}
