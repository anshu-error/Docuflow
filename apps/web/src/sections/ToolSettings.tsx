type ToolSettingsProps = {
  name: string;
  label: string;
  options: string[];
  help: string;
};

function ToolSettings({ name, label, options, help }: ToolSettingsProps) {
  return (
    <label className="setting-field">
      <span>{label}</span>
      <select name={name} defaultValue={options[0]}>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
      <small>{help}</small>
    </label>
  );
}

export default ToolSettings;
