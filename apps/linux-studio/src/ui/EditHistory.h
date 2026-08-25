#pragma once

#include <QVector>

namespace vs {

/// Undo/redo stack used by the canvas (max 32 snapshots). Timeline keeps its own stacks.
template <typename T> struct EditHistory {
  void push(const T &snapshot) {
    m_undo.push_back(snapshot);
    if (m_undo.size() > 32)
      m_undo.removeFirst();
    m_redo.clear();
  }

  bool undo(T &current) {
    if (m_undo.isEmpty())
      return false;
    m_redo.push_back(current);
    current = m_undo.takeLast();
    return true;
  }

  bool redo(T &current) {
    if (m_redo.isEmpty())
      return false;
    m_undo.push_back(current);
    current = m_redo.takeLast();
    return true;
  }

  bool canUndo() const { return !m_undo.isEmpty(); }
  bool canRedo() const { return !m_redo.isEmpty(); }
  void clear() {
    m_undo.clear();
    m_redo.clear();
  }

private:
  QVector<T> m_undo;
  QVector<T> m_redo;
};

} // namespace vs
