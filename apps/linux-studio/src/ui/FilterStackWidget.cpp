#include "ui/FilterStackWidget.h"
#include "ui/EffectCatalog.h"

#include <QCheckBox>
#include <QDoubleSpinBox>
#include <QFileDialog>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QSignalBlocker>
#include <QVBoxLayout>
#include <algorithm>

FilterStackWidget::FilterStackWidget(QWidget *parent) : QWidget(parent) {
  m_list = new QVBoxLayout(this);
  m_list->setContentsMargins(0, 0, 0, 0);
  m_list->setSpacing(6);
  rebuild();
}

void FilterStackWidget::setEnabled(bool on) { QWidget::setEnabled(on); }

ClipFilter *FilterStackWidget::findMut(const QString &id) {
  for (ClipFilter &f : m_filters) {
    if (f.id == id)
      return &f;
  }
  return nullptr;
}

void FilterStackWidget::setFilters(const QVector<ClipFilter> &filters) {
  m_block = true;
  m_filters = filters;
  rebuild();
  m_block = false;
}

void FilterStackWidget::emitChanged() {
  if (!m_block)
    emit filtersChanged(m_filters);
}

void FilterStackWidget::rebuild() {
  while (QLayoutItem *it = m_list->takeAt(0)) {
    if (it->widget())
      it->widget()->deleteLater();
    delete it;
  }
  int n = 0;
  const vs::FilterInfo *rows = vs::filterTable(&n);
  for (int i = 0; i < n; ++i) {
    const QString id = QString::fromLatin1(rows[i].id);
    const QString label = QString::fromUtf8(rows[i].labelEs);
    ClipFilter *existing = findMut(id);
    ClipFilter cur;
    cur.id = id;
    if (existing)
      cur = *existing;

    auto *row = new QWidget(this);
    auto *lay = new QVBoxLayout(row);
    lay->setContentsMargins(0, 0, 0, 0);
    lay->setSpacing(4);
    auto *on = new QCheckBox(label, row);
    on->setChecked(existing && existing->enabled);
    lay->addWidget(on);

    if (id == QLatin1String("lut3d")) {
      auto *path = new QLineEdit(cur.path, row);
      path->setPlaceholderText(QStringLiteral("archivo .cube"));
      auto *browse = new QPushButton(QStringLiteral("Elegir LUT…"), row);
      lay->addWidget(path);
      lay->addWidget(browse);
      connect(browse, &QPushButton::clicked, this, [this, path] {
        const QString p = QFileDialog::getOpenFileName(this, QStringLiteral("LUT 3D"), QString(),
                                                       QStringLiteral("CUBE (*.cube)"));
        if (!p.isEmpty())
          path->setText(p);
      });
      auto applyLut = [this, id, on, path] {
        ClipFilter f;
        f.id = id;
        f.enabled = on->isChecked();
        f.path = path->text().trimmed();
        ClipFilter *slot = findMut(id);
        if (f.enabled) {
          if (slot)
            *slot = f;
          else
            m_filters.push_back(f);
        } else if (slot) {
          m_filters.erase(std::remove_if(m_filters.begin(), m_filters.end(),
                                         [&](const ClipFilter &x) { return x.id == id; }),
                          m_filters.end());
        }
        emitChanged();
      };
      connect(on, &QCheckBox::toggled, this, applyLut);
      connect(path, &QLineEdit::editingFinished, this, applyLut);
      m_list->addWidget(row);
      continue;
    }
    if (id == QLatin1String("chromakey")) {
      auto *color = new QLineEdit(cur.color.isEmpty() ? QStringLiteral("#00ff00") : cur.color, row);
      auto *sim = new QDoubleSpinBox(row);
      sim->setRange(0.02, 0.8);
      sim->setSingleStep(0.02);
      sim->setValue(cur.similarity);
      auto *blend = new QDoubleSpinBox(row);
      blend->setRange(0.0, 0.5);
      blend->setSingleStep(0.02);
      blend->setValue(cur.blend);
      lay->addWidget(new QLabel(QStringLiteral("Color (#RRGGBB)"), row));
      lay->addWidget(color);
      lay->addWidget(new QLabel(QStringLiteral("Similitud"), row));
      lay->addWidget(sim);
      lay->addWidget(new QLabel(QStringLiteral("Mezcla"), row));
      lay->addWidget(blend);
      auto applyKey = [this, id, on, color, sim, blend] {
        ClipFilter f;
        f.id = id;
        f.enabled = on->isChecked();
        f.color = color->text().trimmed();
        f.similarity = sim->value();
        f.blend = blend->value();
        ClipFilter *slot = findMut(id);
        if (f.enabled) {
          if (slot)
            *slot = f;
          else
            m_filters.push_back(f);
        } else if (slot) {
          m_filters.erase(std::remove_if(m_filters.begin(), m_filters.end(),
                                         [&](const ClipFilter &x) { return x.id == id; }),
                          m_filters.end());
        }
        emitChanged();
      };
      connect(on, &QCheckBox::toggled, this, applyKey);
      connect(color, &QLineEdit::editingFinished, this, applyKey);
      connect(sim, qOverload<double>(&QDoubleSpinBox::valueChanged), this, applyKey);
      connect(blend, qOverload<double>(&QDoubleSpinBox::valueChanged), this, applyKey);
      m_list->addWidget(row);
      continue;
    }

    auto *amt = new QDoubleSpinBox(row);
    amt->setRange(0.0, 1.0);
    amt->setSingleStep(0.05);
    amt->setValue(existing ? existing->amount : 0.4);
    amt->setToolTip(QStringLiteral("Intensidad"));
    if (id != QLatin1String("bw"))
      lay->addWidget(amt);
    auto apply = [this, id, on, amt] {
      ClipFilter f;
      f.id = id;
      f.enabled = on->isChecked();
      f.amount = amt->value();
      ClipFilter *slot = findMut(id);
      if (f.enabled) {
        if (slot)
          *slot = f;
        else
          m_filters.push_back(f);
      } else if (slot) {
        m_filters.erase(std::remove_if(m_filters.begin(), m_filters.end(),
                                       [&](const ClipFilter &x) { return x.id == id; }),
                        m_filters.end());
      }
      emitChanged();
    };
    connect(on, &QCheckBox::toggled, this, apply);
    connect(amt, qOverload<double>(&QDoubleSpinBox::valueChanged), this, apply);
    m_list->addWidget(row);
  }
}
