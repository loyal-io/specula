//! Política de religação do server (spec 001, "Ciclo de vida", item 1). Pura: sem processo, sem janela.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// Religações permitidas dentro da janela de tempo.
pub const MAX_RESTARTS: u32 = 3;
const WINDOW: Duration = Duration::from_secs(60);
const BASE_DELAY: Duration = Duration::from_millis(500);

#[derive(Debug, PartialEq, Eq)]
pub enum Decision {
    /// Religar depois de esperar.
    Restart(Duration),
    /// Passou do teto: mostrar o erro e o botão "Tentar novamente".
    GiveUp,
}

#[derive(Default)]
pub struct Supervisor {
    restarts: VecDeque<Instant>,
}

impl Supervisor {
    /// Decide o que fazer quando o server cai em `now`. Espera crescente: 0,5 s, 1 s, 2 s.
    pub fn on_exit(&mut self, now: Instant) -> Decision {
        while let Some(first) = self.restarts.front() {
            if now.duration_since(*first) > WINDOW {
                self.restarts.pop_front();
            } else {
                break;
            }
        }
        let done = u32::try_from(self.restarts.len()).unwrap_or(MAX_RESTARTS);
        if done >= MAX_RESTARTS {
            return Decision::GiveUp;
        }
        self.restarts.push_back(now);
        Decision::Restart(BASE_DELAY * 2u32.pow(done))
    }

    /// Religações já feitas dentro da janela (para mostrar "tentativa N de 3").
    pub fn attempts(&self) -> u32 {
        u32::try_from(self.restarts.len()).unwrap_or(MAX_RESTARTS)
    }

    /// "Tentar novamente": o usuário pediu, o histórico recomeça.
    pub fn reset(&mut self) {
        self.restarts.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::{Decision, Supervisor};
    use std::time::{Duration, Instant};

    #[test]
    fn waits_longer_each_time_then_gives_up_at_the_cap() {
        let mut supervisor = Supervisor::default();
        let t0 = Instant::now();
        assert_eq!(
            supervisor.on_exit(t0),
            Decision::Restart(Duration::from_millis(500))
        );
        assert_eq!(
            supervisor.on_exit(t0),
            Decision::Restart(Duration::from_secs(1))
        );
        assert_eq!(
            supervisor.on_exit(t0),
            Decision::Restart(Duration::from_secs(2))
        );
        assert_eq!(supervisor.attempts(), 3);
        assert_eq!(supervisor.on_exit(t0), Decision::GiveUp);
    }

    #[test]
    fn old_restarts_leave_the_window() {
        let mut supervisor = Supervisor::default();
        let t0 = Instant::now();
        for _ in 0..3 {
            supervisor.on_exit(t0);
        }
        assert_eq!(
            supervisor.on_exit(t0 + Duration::from_secs(61)),
            Decision::Restart(Duration::from_millis(500))
        );
    }

    #[test]
    fn reset_starts_over() {
        let mut supervisor = Supervisor::default();
        let t0 = Instant::now();
        for _ in 0..3 {
            supervisor.on_exit(t0);
        }
        supervisor.reset();
        assert_eq!(
            supervisor.on_exit(t0),
            Decision::Restart(Duration::from_millis(500))
        );
    }
}
