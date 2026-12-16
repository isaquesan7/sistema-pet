import StyledSelect from "./StyledSelect.jsx";
import Modal from "./Modal.jsx";
import FormField from "./FormField.jsx";
import InlineNotice from "./InlineNotice.jsx";
export function ClientRegistrationModal({open,editingClient,form,updateField,submit,formError,pending,closeModal,formId="client-form"}){return (
      <Modal
        open={open}
        title={editingClient ? "Editar cliente" : "Novo cliente"}
        subtitle={editingClient ? "Atualize os dados do tutor sem perder o histórico." : "Cadastre um novo tutor na organização."}
        onClose={closeModal}
        size="lg"
        drawer
        footer={
          <>
            <button type="button" className="ghost-button" onClick={closeModal} disabled={pending}>Cancelar</button>
            <button type="submit" form={formId} className="primary-button" disabled={pending}>
              {pending ? "Salvando..." : editingClient ? "Salvar alterações" : "Cadastrar cliente"}
            </button>
          </>
        }
      >
        <form id={formId} className="form-stack" onSubmit={submit}>
          <InlineNotice tone="error">{formError}</InlineNotice>

          <div className="form-section">
            <div className="form-section__heading">
              <strong>Identificação</strong>
              <span>Dados principais do tutor.</span>
            </div>
            <div className="form-grid form-grid--2">
              <FormField label="Nome completo" className="form-field--wide">
                <input className="form-control" value={form.nome} onChange={(e) => updateField("nome", e.target.value)} required />
              </FormField>
              <FormField label="CPF / CNPJ">
                <input className="form-control" value={form.cpfCnpj} onChange={(e) => updateField("cpfCnpj", e.target.value)} placeholder="Somente números ou formatado" />
              </FormField>
              <FormField label="Data de nascimento">
                <input className="form-control" type="date" value={form.dataNascimento} onChange={(e) => updateField("dataNascimento", e.target.value)} />
              </FormField>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section__heading"><strong>Contato</strong><span>Informações usadas pela recepção e pelo portal.</span></div>
            <div className="form-grid form-grid--3">
              <FormField label="WhatsApp"><input className="form-control" value={form.whatsapp} onChange={(e) => updateField("whatsapp", e.target.value)} /></FormField>
              <FormField label="Telefone"><input className="form-control" value={form.telefone} onChange={(e) => updateField("telefone", e.target.value)} /></FormField>
              <FormField label="E-mail"><input className="form-control" type="email" value={form.email} onChange={(e) => updateField("email", e.target.value)} /></FormField>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section__heading"><strong>Endereço</strong><span>Opcional, mas útil para cadastro completo e documentos.</span></div>
            <div className="form-grid form-grid--4">
              <FormField label="CEP"><input className="form-control" value={form.cep} onChange={(e) => updateField("cep", e.target.value)} /></FormField>
              <FormField label="Logradouro" className="form-field--span-2"><input className="form-control" value={form.logradouro} onChange={(e) => updateField("logradouro", e.target.value)} /></FormField>
              <FormField label="Número"><input className="form-control" value={form.numero} onChange={(e) => updateField("numero", e.target.value)} /></FormField>
              <FormField label="Complemento"><input className="form-control" value={form.complemento} onChange={(e) => updateField("complemento", e.target.value)} /></FormField>
              <FormField label="Bairro"><input className="form-control" value={form.bairro} onChange={(e) => updateField("bairro", e.target.value)} /></FormField>
              <FormField label="Cidade"><input className="form-control" value={form.cidade} onChange={(e) => updateField("cidade", e.target.value)} /></FormField>
              <FormField label="UF"><input className="form-control" maxLength={2} value={form.estado} onChange={(e) => updateField("estado", e.target.value.toUpperCase())} /></FormField>
            </div>
          </div>

          <FormField label="Observações">
            <textarea className="form-control form-control--textarea" rows={3} value={form.observacoes} onChange={(e) => updateField("observacoes", e.target.value)} />
          </FormField>
        </form>
      </Modal>
);}
export function PetRegistrationModal({open,editingPet,form,updateField,submit,formError,pending,closeModal,setForm,clients,species,breeds,lockedTutor=false,formId="pet-form"}){return (
      <Modal
        open={open}
        title={editingPet ? "Editar pet" : "Novo pet"}
        subtitle={editingPet ? "Atualize o cadastro sem perder o histórico do animal." : "Vincule o animal a um tutor e complete os dados essenciais."}
        onClose={closeModal}
        size="lg"
        footer={<><button type="button" className="ghost-button" onClick={closeModal} disabled={pending}>Cancelar</button><button type="submit" form={formId} className="primary-button" disabled={pending}>{pending ? "Salvando..." : editingPet ? "Salvar alterações" : "Cadastrar pet"}</button></>}
      >
        <form id={formId} className="form-stack" onSubmit={submit}>
          <InlineNotice tone="error">{formError}</InlineNotice>

          <div className="form-section">
            <div className="form-section__heading"><strong>Identificação</strong><span>Informações principais do animal.</span></div>
            <div className="form-grid form-grid--3">
              <FormField label="Tutor" className="form-field--wide">
                <StyledSelect className="form-control" value={form.clienteId} onChange={(e) => updateField("clienteId", e.target.value)} disabled={Boolean(editingPet)||lockedTutor} required={!editingPet}>
                  <option value="">Selecione o tutor</option>
                  {clients.map((client) => <option key={client.id} value={client.id}>{client.nome}</option>)}
                </StyledSelect>
              </FormField>
              <FormField label="Nome"><input className="form-control" value={form.nome} onChange={(e) => updateField("nome", e.target.value)} required /></FormField>
              <FormField label="Sexo"><StyledSelect className="form-control" value={form.sexo} onChange={(e) => updateField("sexo", e.target.value)}><option value="NAO_INFORMADO">Não informado</option><option value="MACHO">Macho</option><option value="FEMEA">Fêmea</option></StyledSelect></FormField>
              <FormField label="Espécie"><StyledSelect className="form-control" value={form.especieId} onChange={(e) => setForm((current) => ({ ...current, especieId: e.target.value, racaId: "" }))} required><option value="">Selecione</option>{species.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</StyledSelect></FormField>
              <FormField label="Raça"><StyledSelect className="form-control" value={form.racaId} onChange={(e) => updateField("racaId", e.target.value)} disabled={!form.especieId}><option value="">Não informada / SRD</option>{breeds.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</StyledSelect></FormField>
              <FormField label="Nascimento"><input className="form-control" type="date" value={form.dataNascimento} onChange={(e) => updateField("dataNascimento", e.target.value)} /></FormField>
              <FormField label="Castrado"><StyledSelect className="form-control" value={form.castrado} onChange={(e) => updateField("castrado", e.target.value)}><option value="">Não informado</option><option value="true">Sim</option><option value="false">Não</option></StyledSelect></FormField>
              <FormField label={editingPet ? "Novo peso (opcional)" : "Peso inicial (kg)"} hint={editingPet ? "Se preenchido, será criado um novo registro no histórico." : "Opcional."}><input className="form-control" type="number" min="0" step="0.01" value={form.peso} onChange={(e) => updateField("peso", e.target.value)} /></FormField>
              <FormField label="Cor"><input className="form-control" value={form.cor} onChange={(e) => updateField("cor", e.target.value)} /></FormField>
              <FormField label="Microchip"><input className="form-control" value={form.microchip} onChange={(e) => updateField("microchip", e.target.value)} /></FormField>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section__heading"><strong>Saúde e manejo</strong><span>Alertas básicos que devem acompanhar o animal em qualquer setor.</span></div>
            <div className="form-grid form-grid--2">
              <FormField label="Alergias"><textarea className="form-control form-control--textarea" rows={3} value={form.alergias} onChange={(e) => updateField("alergias", e.target.value)} /></FormField>
              <FormField label="Doenças preexistentes"><textarea className="form-control form-control--textarea" rows={3} value={form.doencasPreexistentes} onChange={(e) => updateField("doencasPreexistentes", e.target.value)} /></FormField>
              <FormField label="Observações" className="form-field--wide"><textarea className="form-control form-control--textarea" rows={3} value={form.observacoes} onChange={(e) => updateField("observacoes", e.target.value)} /></FormField>
            </div>
          </div>
        </form>
      </Modal>
);}

