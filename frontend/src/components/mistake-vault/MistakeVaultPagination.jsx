import ExamPagination from '../exams/ExamPagination'

export default function MistakeVaultPagination({ pagination, onPageChange }) {
  return <ExamPagination pagination={pagination} onPageChange={onPageChange} />
}
