package services

import (
	"errors"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"

	"warehouse-app/internal/db"
)

const adminPasswordLength = 9

// بصمة bcrypt فقط؛ الكلمة السرية غير مخزنة أو مضمّنة في المستند.
const adminPasswordHash = "$2a$12$leLTGvhAeia8xW8eAziyj.dmsLx9FcjpEvs4z7N2880A0isuHBkE"

type AdminService struct {
	base
	mu          sync.Mutex
	active      bool
	activatedAt time.Time
	failed      int
	lockedUntil time.Time
	lockMinutes int
}

func NewAdminService(m *db.Manager) *AdminService {
	return &AdminService{base: base{m}, lockMinutes: 1}
}

func (s *AdminService) Status() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active && time.Since(s.activatedAt) >= 10*time.Minute {
		s.active = false
	}
	return s.active
}

func (s *AdminService) Enter(digits string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(digits) != adminPasswordLength {
		return false, nil
	}
	if time.Now().Before(s.lockedUntil) {
		return false, nil
	}
	if bcrypt.CompareHashAndPassword([]byte(adminPasswordHash), []byte(digits)) == nil {
		s.active = true
		s.activatedAt = time.Now()
		s.failed = 0
		s.lockMinutes = 1
		return true, nil
	}
	s.failed++
	if s.failed >= 5 {
		s.lockedUntil = time.Now().Add(time.Duration(s.lockMinutes) * time.Minute)
		s.lockMinutes *= 2
		s.failed = 0
	}
	return false, errors.New("")
}

func (s *AdminService) Exit() { s.mu.Lock(); s.active = false; s.mu.Unlock() }
