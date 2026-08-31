#include "ui/ExportQueueModel.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static vs::ExportJob makeJob(const char *id, const char *title) {
  vs::ExportJob j;
  j.id = QString::fromUtf8(id);
  j.title = QString::fromUtf8(title);
  j.kind = vs::ExportKind::Clip;
  return j;
}

static void testFifo() {
  vs::ExportQueueModel q;
  q.enqueue(makeJob("a", "uno"));
  q.enqueue(makeJob("b", "dos"));
  expect(q.queuedCount() == 2, "dos en cola");
  expect(q.startNext(), "arranca el primero");
  expect(q.runningJob() && q.runningJob()->id == QLatin1String("a"), "FIFO: a corre");
  expect(q.queuedCount() == 1, "b sigue pendiente");
  expect(!q.startNext(), "no arranca otro mientras corre");
  q.setRunningProgress(40);
  expect(q.runningJob()->progress == 40, "progreso del activo");
  q.finishRunning(true, QStringLiteral("/tmp/a.mp4"));
  expect(q.doneCount() == 1, "a listo");
  expect(q.runningCount() == 0, "nada corriendo");
  expect(q.startNext(), "arranca b");
  expect(q.runningJob()->id == QLatin1String("b"), "FIFO: b despues de a");
}

static void testCancelPendingLeavesRunning() {
  vs::ExportQueueModel q;
  q.enqueue(makeJob("a", "uno"));
  q.enqueue(makeJob("b", "dos"));
  q.startNext();
  expect(q.cancelJob(QStringLiteral("b")), "cancela pendiente");
  expect(q.runningJob() && q.runningJob()->id == QLatin1String("a"), "running intacto");
  expect(q.runningJob()->status == vs::ExportJobStatus::Running, "a sigue Running");
  expect(!q.cancelJob(QStringLiteral("a")), "cancelar running no cambia el modelo");
  expect(q.jobs[1].status == vs::ExportJobStatus::Cancelled, "b cancelled");
}

static void testCancelQueued() {
  vs::ExportQueueModel q;
  q.enqueue(makeJob("a", "uno"));
  q.enqueue(makeJob("b", "dos"));
  q.enqueue(makeJob("c", "tres"));
  q.startNext();
  q.cancelQueued();
  expect(q.runningJob() && q.runningJob()->id == QLatin1String("a"), "running no se toca");
  expect(q.jobs[1].status == vs::ExportJobStatus::Cancelled, "b cancelled");
  expect(q.jobs[2].status == vs::ExportJobStatus::Cancelled, "c cancelled");
  expect(q.queuedCount() == 0, "cola vacia");
  q.markRunningCancelled();
  expect(q.runningCount() == 0, "running marcado cancelled");
  expect(q.jobs[0].status == vs::ExportJobStatus::Cancelled, "a cancelled tras kill");
}

static void testFinishFailed() {
  vs::ExportQueueModel q;
  q.enqueue(makeJob("a", "uno"));
  q.startNext();
  q.finishRunning(false, QStringLiteral("ffmpeg fallo"));
  expect(q.jobs[0].status == vs::ExportJobStatus::Failed, "failed");
  expect(q.jobs[0].error == QStringLiteral("ffmpeg fallo"), "mensaje");
  expect(q.doneCount() == 0, "failed no cuenta como done");
}

static void testAutoId() {
  vs::ExportQueueModel q;
  vs::ExportJob j;
  j.title = QStringLiteral("seq");
  const QString id = q.enqueue(j);
  expect(!id.isEmpty(), "id generado");
  expect(q.jobs[0].status == vs::ExportJobStatus::Queued, "nuevo job en cola");
}

int main() {
  testFifo();
  testCancelPendingLeavesRunning();
  testCancelQueued();
  testFinishFailed();
  testAutoId();
  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok export_queue_test\n");
  return 0;
}
