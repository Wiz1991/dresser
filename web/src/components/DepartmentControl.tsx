import type { Settings } from '../../../domain/types.ts';
import { SegmentedControl } from './ui/SegmentedControl.tsx';

type Department = Settings['dept'];

const DEPARTMENTS: [Department, string][] = [
  ['women', 'Women'],
  ['men', 'Men'],
  ['any', 'Both'],
];

interface DepartmentControlProps {
  value: Department;
  onChange: (department: Department) => void;
}

export const DepartmentControl = (props: DepartmentControlProps) => (
  <SegmentedControl label="Department" options={DEPARTMENTS} {...props} />
);
